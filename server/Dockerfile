# «پرنده‌های من» server for Liara (docker platform). Build from the repo root: the image needs app/ and server/.
FROM node:22-alpine
WORKDIR /srv
COPY app ./app
COPY server ./server
RUN rm -rf app/tests
ENV PORT=3000 DATA_DIR=/data NODE_ENV=production
EXPOSE 3000
USER node
CMD ["node", "server/index.mjs"]
