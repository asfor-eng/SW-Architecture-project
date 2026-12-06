FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY tsconfig.json vite.config.ts index.html ./
COPY src ./src
RUN npm run build
ENV NODE_ENV=production
EXPOSE 4173
CMD ["npm", "start"]
