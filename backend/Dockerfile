FROM mwader/static-ffmpeg:9.1-1@sha256:52d9dd0ea1d6521e6205634f27bb187860b1c5a4bb8f7f1279aded27184ae138 AS video
FROM python:3.13.18-slim@sha256:8ecf205d1da0963036b80808e1d91b2a92c6eb305ecf9e663b5b4934e33d0f1f AS build
COPY requirements.txt /
RUN --mount=type=bind,source=wheels,target=/wheels if ls /wheels/django-*.whl >/dev/null 2>&1; then export PIP_NO_INDEX=1; fi; pip install --find-links=/wheels --no-cache-dir --require-hashes --prefix=/deps -r /requirements.txt
FROM python:3.13.18-slim@sha256:8ecf205d1da0963036b80808e1d91b2a92c6eb305ecf9e663b5b4934e33d0f1f
ENV HOME=/tmp PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
# Keep package installation and its bundled dependencies in the builder.
RUN python -m pip uninstall -y pip && useradd -u 10001 -m app && install -d -o app /media-data /static-data /pending
COPY --from=video /ffmpeg /ffprobe /usr/local/bin/
COPY --from=build /deps /usr/local
WORKDIR /app
COPY --exclude=wheels . .
USER app
CMD ["gunicorn","config.wsgi","--bind","0.0.0.0:8000","--workers","2","--threads","2","--timeout","60"]
