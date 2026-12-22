# Gullane Links: rules for AI coding agents

Read [README.md](README.md) first. Where it says to push to `main`, follow the rules below instead.

## Push your work, and never merge without Will's word

These apply every time, whether or not the prompt repeats them.

1. **Use your own branch, never `main`**, for example `grok/<short-name>` or `gemini/<short-name>`.
2. **Commit and push that branch to GitHub at every checkpoint**, and always before you stop or ask Will a question. Work that is only on the computer can't be checked.
3. **Confirm the push landed:** run `git ls-remote origin <your-branch>` and check that it shows the same commit as `git rev-parse HEAD`.
4. **Then tell Will** the branch name, what changed and what is left to do.
5. **Never merge into `main`, push to `main` or publish without Will's word.** If his prompt already gives it for a named branch, that counts, for that branch only.
6. **Never force-push**, and leave every other branch alone.
7. **If a push fails**, show Will the exact error. Don't say it is done.
