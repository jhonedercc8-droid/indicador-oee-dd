FROM node:22-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
ENV DATOS=/datos PORT=3000
VOLUME /datos
EXPOSE 3000
CMD ["node","server.js"]
