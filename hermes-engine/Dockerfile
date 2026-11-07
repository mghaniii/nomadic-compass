# Nomadic Compass: pinned official NousResearch Hermes Agent image.
FROM nousresearch/hermes-agent:v2026.9.14

USER root
COPY --chown=hermes:hermes skills/ /home/hermes/.hermes/skills/

ENV API_SERVER_ENABLED=true \
    API_SERVER_HOST=0.0.0.0 \
    API_SERVER_PORT=8642 \
    API_SERVER_CORS_ORIGINS="" \
    API_SERVER_MODEL_NAME=nomadic-compass-hermes

USER hermes
WORKDIR /home/hermes

CMD ["hermes", "gateway"]
