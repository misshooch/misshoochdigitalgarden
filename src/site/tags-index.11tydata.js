require("dotenv").config();
const settings = require("../helpers/constants");
const pluginLoader = require("../helpers/pluginLoader");

// Every hashtag in the archive (/tags/), sized by how often it is used.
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
    title: () => "Tags",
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
