// Every hashtag used in a published note, for the tag pages (/tags/<slug>/,
// /tags/) and the "// related" sidebar list. Write #anything in a note in
// Obsidian and publish: its tag page appears on its own, no code needed.
const { refreshIndex } = require("../../helpers/hashtags");

module.exports = function () {
  return refreshIndex();
};
