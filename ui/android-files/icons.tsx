// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

const paths = {
  transfer: "M3 8h17l-5-5m6 13H4l5 5",
  upload: "M3 12h18m-7-7 7 7-7 7",
  download: "M21 12H3m7 7-7-7 7-7",
  expand: "m9 5 7 7-7 7",
  collapse: "m5 9 7 7 7-7",
  sort: "M12 4v16m-5-5 5 5 5-5",
  add: "M3 19V5h7l3 3h8v11ZM9 13.5h6M12 10.5v6",
  edit: "m4 16 13-13 4 4L8 20l-5 1ZM14 6l4 4",
  remove: "M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15m-8 4v7m4-7v7",
  preview: "M2 12Q12 -3 22 12Q12 27 2 12M15 12a3 3 0 1 0-6 0 3 3 0 0 0 6 0",
  stop: "M5 5h14v14H5Z",
  start: "M6 3l14 9-14 9Z",
  restart: "M4 4v6h6m-6 0a8.5 8.5 0 1 1 1 7",
  desktop: "M4 4h16a1 1 0 0 1 1 1v11H3V5a1 1 0 0 1 1-1M12 16v4m-5 0h10",
  phone:
    "M7 2h10a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1M11 19h2",
  up: "M12 20V4m-7 7 7-7 7 7",
  refresh: "M20 10a8 8 0 1 0-1 7m1-13v6h-6",
  directory:
    "M2 6a2 2 0 0 1 2-2h5l3 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2ZM2 10h20",
  file: "M5 2h9l5 5v15H5ZM14 2v6h5M9 12h6m-6 4h4",
  other: "M10 7 13 4a5 5 0 0 1 7 7l-3 3M14 17l-3 3a5 5 0 0 1-7-7l3-3m1 6 8-8",
};

/**
 * Renders a file browser symbol at the current text size.
 * @param props Symbol name.
 * @returns Decorative SVG.
 */
export const Icon = ({ name }: { name: keyof typeof paths }) => (
  <svg
    width="1em"
    height="1em"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d={paths[name]} />
  </svg>
);
