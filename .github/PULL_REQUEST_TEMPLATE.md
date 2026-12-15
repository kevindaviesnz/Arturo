## Summary
Briefly describe what this PR changes and why.

## Checklist
- [ ] `npm run typecheck` and `npm run build` pass in `cli/`
- [ ] `npm run test:run` passes in `cli/` (and `npm run test:bridges` if bridge code changed)
- [ ] User-facing terminal copy is clear, concise, and free of developer jargon
- [ ] Documentation / `/help` / `cli/docs/command-reference.md` updated if commands or behaviour changed
- [ ] Security boundaries preserved (if touching `runtime/approvals*`, `policy/`, `procedures/`, `integrations/`, or `offterminal/`, tamper/refusal tests are included)
- [ ] No real `.env` files, secrets, or personal data included
