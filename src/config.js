const { app } = require("electron");

const LIVE = "https://luminaworship.base44.app";

// Another address can only be used while developing, never in an installed copy.
exports.APP_URL = (!app.isPackaged && process.env.SELAH_URL) || LIVE;
exports.APP_ORIGIN = new URL(exports.APP_URL).origin;
