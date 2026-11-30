FROM node:22-slim
WORKDIR /app
COPY . .
ENV DATA_DIR=/data HOST=0.0.0.0 TRUST_PROXY=1
EXPOSE 3000
CMD ["node", "server.js"]
