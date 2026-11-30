FROM node:24-bookworm-slim
WORKDIR /reader
RUN npm install --no-audit --no-fund --save-exact playwright@1.64.1 \
    && PLAYWRIGHT_BROWSERS_PATH=/opt/browser npx playwright install --with-deps chromium \
    && rm -rf /var/lib/apt/lists/* \
    && mkdir /egress && chown 1000:1000 /egress
ENV PLAYWRIGHT_BROWSERS_PATH=/opt/browser
COPY *.mjs ./
USER 1000:1000
CMD ["node", "relay.mjs"]
