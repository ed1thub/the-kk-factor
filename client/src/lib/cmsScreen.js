import { lazy } from "react";

// Readers never download the CMS: its code and styles load when a CMS screen is opened.
export const cmsScreen = (name) => lazy(() => import("../cms.js").then((cms) => ({ default: cms[name] })));
