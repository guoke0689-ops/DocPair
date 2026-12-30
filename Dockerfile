FROM node:22-alpine
WORKDIR /opt/docpair
ENV NODE_ENV=production
COPY LICENSE ./
COPY bin/docpair.js ./bin/
COPY src/check.js src/meaning.js src/context.js src/batch.js src/workspace.js src/verify-edits.js ./src/
WORKDIR /docs
USER node
ENTRYPOINT ["node", "/opt/docpair/bin/docpair.js"]
CMD ["--help"]
