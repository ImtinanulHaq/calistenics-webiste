FROM node:26.15.1-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS dependencies
WORKDIR /ui
COPY frontend/package*.json ./
RUN npm ci --legacy-peer-deps
FROM dependencies AS build
COPY frontend .
RUN npm run build
FROM mwader/static-ffmpeg:9.1-1@sha256:52d9dd0ea1d6521e6205634f27bb187860b1c5a4bb8f7f1279aded27184ae138 AS video
FROM python:3.15.3-slim@sha256:0f67aa500f18586fe4e9bb124c4431661e28e5254fddab76027fc8b8fc751b8a AS pythonbuild
COPY backend/requirements.txt backend/render.txt /
RUN --mount=type=bind,source=backend/wheels,target=/wheels \
    if ls /wheels/whitenoise-*.whl >/dev/null 2>&1; then export PIP_NO_INDEX=1; fi; \
    pip install --find-links=/wheels --no-cache-dir --require-hashes --prefix=/deps -r /requirements.txt -r /render.txt
FROM python:3.15.3-slim@sha256:0f67aa500f18586fe4e9bb124c4431661e28e5254fddab76027fc8b8fc751b8a
ENV HOME=/tmp PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
# Keep package installation and its bundled dependencies in the builder.
RUN python -m pip uninstall -y pip && useradd -u 10001 -m app && install -d -o app /media-data /static-data /pending
COPY --from=video /ffmpeg /ffprobe /usr/local/bin/
COPY --from=pythonbuild /deps /usr/local
COPY --from=build /ui/dist /frontend/dist
RUN python -m whitenoise.compress /frontend/dist/assets
WORKDIR /app
COPY backend/apps apps
COPY backend/config config
COPY backend/seed_assets seed_assets
COPY backend/manage.py backend/start ./
ENV DJANGO_SETTINGS_MODULE=config.settings.render AWS_REQUEST_CHECKSUM_CALCULATION=when_required AWS_RESPONSE_CHECKSUM_VALIDATION=when_required
USER app
CMD ["sh","start"]
