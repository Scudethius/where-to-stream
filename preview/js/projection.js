// Mercator, the nautical chart projection: a straight line on it is a constant compass course.
export const W = 3600; // units for all 360 degrees
const north = 77, south = -56;
const merc = lat => Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) * W / (2 * Math.PI);
export const TOP = merc(north);
export const BOTTOM = Math.round(TOP - merc(south)); // map height
export const project = (lat, lng) => [(lng + 180) * W / 360, TOP - merc(Math.max(-85, Math.min(85, lat)))];
