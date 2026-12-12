import { describe, expect, it } from 'vitest';
// @ts-expect-error ESM helper script without .d.ts
import { validateCommitMessage } from '../scripts/validate-commit-msg.mjs';

describe('validateCommitMessage', () => {
  it('accepts standard Conventional Commits with optional scope', () => {
    expect(validateCommitMessage('feat(ui): add category badges')).toEqual({
      valid: true,
      header: 'feat(ui): add category badges',
    });
    expect(validateCommitMessage('fix(parser,ui): preserve scroll position')).toMatchObject({
      valid: true,
    });
    expect(validateCommitMessage('chore: update dependencies')).toMatchObject({ valid: true });
    expect(validateCommitMessage('refactor!: drop legacy support')).toMatchObject({ valid: true });
    expect(validateCommitMessage('ci(github): check PR titles')).toMatchObject({ valid: true });
  });

  it('ignores comment lines and allows Git auto-generated merge/revert headers', () => {
    expect(
      validateCommitMessage("# Please enter commit message\n\nfix(treemap): guard resize\n# comment")
    ).toMatchObject({
      valid: true,
      header: 'fix(treemap): guard resize',
    });
    expect(validateCommitMessage("Merge branch 'main' into feat/test")).toMatchObject({
      valid: true,
    });
    expect(validateCommitMessage('Revert "feat: something"')).toMatchObject({ valid: true });
  });

  it('rejects empty, malformed, uppercase, or untyped commit messages', () => {
    expect(validateCommitMessage('')).toMatchObject({ valid: false });
    expect(validateCommitMessage('# only comments')).toMatchObject({ valid: false });
    expect(validateCommitMessage('updated stuff')).toMatchObject({ valid: false });
    expect(validateCommitMessage('Feat(ui): uppercase type')).toMatchObject({ valid: false });
    expect(validateCommitMessage('feat(UI): uppercase scope')).toMatchObject({ valid: false });
    expect(validateCommitMessage('feat(ui):missing space')).toMatchObject({ valid: false });
    expect(validateCommitMessage('feat(ui):   ')).toMatchObject({ valid: false });
    expect(validateCommitMessage('unknown(ui): unsupported type')).toMatchObject({ valid: false });
  });
});
