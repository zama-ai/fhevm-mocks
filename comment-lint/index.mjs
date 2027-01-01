// ESLint rules for the tags that agents write in comments, as one plugin. It names nothing of the repository that uses
// it: the folder is copied from one to another, and the names of the tags are in `settings.commentTags`.

import { unknownCommentTag, validCodeLink, validUntilTool } from './comment-tags.mjs';
import { files } from './files.mjs';
import { hashCommentsLanguage } from './hash-comments.mjs';
import { solidityCommentsLanguage } from './solidity-comments.mjs';

export { files };

export default {
  meta: { name: 'comment-lint' },
  languages: { 'solidity-comments': solidityCommentsLanguage, 'hash-comments': hashCommentsLanguage },
  rules: {
    'valid-code-link': validCodeLink,
    'valid-until-tool': validUntilTool,
    'unknown-comment-tag': unknownCommentTag,
  },
};
