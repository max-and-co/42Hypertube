FROM mcr.microsoft.com/playwright:v1.65.0-noble
WORKDIR /e2e
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
ENTRYPOINT ["npx", "playwright", "test"]
