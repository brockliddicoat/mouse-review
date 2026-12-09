// Where things live, and the few limits the site works to.

export const REPO = { owner: 'brockliddicoat', name: 'mouse-dev', branch: 'main' };
export const REPO_URL = `https://github.com/${REPO.owner}/${REPO.name}`;

// Questions, and calls on a round, are answered on B's questions page: a private page on the user's
// Claude account (coordination/questions-page/README.md). Only the user's own signed-in account opens it.
export const QUESTIONS_PAGE = 'https://claude.ai/artifact/UPq79hX46r8FXhTj8nXYzZ';
export const QUESTIONS_WORDS = 'Answer on your questions page';

export const THEME_KEY = 'mouse-review:theme';
// What the old version of this site kept in the browser (drafts, and an optional GitHub token).
export const OLD_KEYS = ['mouse-review:v1', 'mouse-review:token'];

export const MASS_LIMIT_G = 30.0;
