# Hugging Face Space (sdk: docker). Copy this file into the Space as "Dockerfile".
FROM node:22
WORKDIR /app
ARG REF=deploy-backend
RUN git clone --depth 1 --branch $REF https://github.com/anasstait/SW-Architecture-project.git . \
 && for d in gateway services/adoption-core services/medical-records services/rescue-geo; do (cd $d && npm ci --no-audit --no-fund && npm run build); done
ENV NODE_ENV=production SOS_RATE_LIMIT_PER_MINUTE=60 CORS_ORIGINS=https://petportal-prototype.vercel.app
EXPOSE 7860
CMD ["bash", "deploy/hf/start.sh"]
