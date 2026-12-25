FROM python:3.13.18-slim@sha256:8ecf205d1da0963036b80808e1d91b2a92c6eb305ecf9e663b5b4934e33d0f1f AS build
COPY requirements.txt /
RUN pip install --no-cache-dir --require-hashes --prefix=/deps -r /requirements.txt
FROM python:3.13.18-slim@sha256:8ecf205d1da0963036b80808e1d91b2a92c6eb305ecf9e663b5b4934e33d0f1f
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/* && useradd -u 10001 -m app && install -d -o app /media-data /static-data /pending
COPY --from=build /deps /usr/local
WORKDIR /app
COPY . .
USER app
CMD ["gunicorn","config.wsgi","--bind","0.0.0.0:8000","--workers","3","--timeout","60"]
