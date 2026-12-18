// Vercel skips the build on exit 0. A branch name alone must never authorize a preview.
const { VERCEL_ENV, VERCEL_GIT_COMMIT_REF: ref, VERCEL_GIT_COMMIT_SHA: sha } = process.env;
if (VERCEL_ENV === 'production') process.exit(1);
const number = /^vercel-preview\/(\d+)$/.exec(ref ?? '')?.[1];
if (number && sha) {
  try {
    const response = await fetch(`https://api.github.com/repos/Cal-Morris/holofolder/pulls/${number}`, {
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error(`GitHub returned ${response.status}`);
    const pr = await response.json();
    if (
      pr.state === 'open' &&
      pr.head.repo?.full_name === 'Cal-Morris/holofolder' &&
      pr.head.sha === sha &&
      pr.labels.some((label) => label.name === 'vercel-preview')
    )
      process.exit(1);
  } catch (error) {
    console.warn('Could not verify preview permission', error);
  }
}
console.log('Skipping preview without a matching labelled PR');
