# Contributing

Thanks for taking the time to look at this — contributions are welcome.

## Ground rules

- One thing per PR. Easier to review, easier to revert.
- Keep the surface area small. This is meant to be a starter people fork; every dependency, file, and clever abstraction has a cost.
- TypeScript strict mode stays on. If you need `any`, leave a comment explaining why.
- Match the existing style. Tabs, double quotes, trailing commas as they are. The `.editorconfig` will keep your editor honest.

## Local dev

```bash
npm install
cp .dev.vars.example .dev.vars
# fill the file in
npm run dev
```

There are no tests yet. If you're fixing a bug, a small repro in an issue is the fastest path to a merged fix.

## Reporting issues

Please include:

- Wrangler version (`npx wrangler --version`)
- Node version (`node --version`)
- The MCP client you're connecting from (Claude Desktop, Cursor, etc.)
- A copy of the relevant output from `npm run tail` if it's a deploy issue

## License

By contributing you agree your changes are released under the MIT license, the same as the rest of the project.
