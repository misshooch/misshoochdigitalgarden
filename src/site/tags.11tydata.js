require("dotenv").config();
const settings = require("../helpers/constants");
const pluginLoader = require("../helpers/pluginLoader");

// One page per hashtag (/tags/<slug>/): every note using it, and the tags it shares notes with.
// Same listing defaults as the A-Z and section pages.
const allSettings = [
  ...settings.ALL_NOTE_SETTINGS,
  ...pluginLoader.getNoteSettingKeys(),
];

module.exports = {
  layout: "layouts/index.njk",
  eleventyExcludeFromCollections: true,
  isTagPage: true,
  eleventyComputed: {
    title: (data) => (data.tag ? "#" + data.tag.name : "Tags"),
    settings: () => {
      const noteSettings = {};
      allSettings.forEach((setting) => {
        noteSettings[setting] = process.env[setting] === "true";
      });
      noteSettings.dgShowBacklinks = false;
      noteSettings.dgShowLocalGraph = false;
      noteSettings.dgShowToc = false;
      return noteSettings;
    },
  },
};
