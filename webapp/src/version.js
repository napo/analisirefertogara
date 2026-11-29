// Single source of truth: "version" in the root package.json (X.Z.0, or X.Z.P for a patch), bumped by
// .githooks/pre-commit or scripts/bump-version.mjs --patch. Shown as X.Z, or X.Z.P when P is not 0 (the
// update check compares it with the release tags, so a patch must not be hidden)
import { version } from '../../package.json'

const [major, minor, patch] = version.split('.')
export const APP_VERSION = Number(patch) ? `${major}.${minor}.${patch}` : `${major}.${minor}`
