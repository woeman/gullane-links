// Course registry. To add a course, create a data file shaped like gullane1.js and add it here.
import { GULLANE_NO1 } from './gullane1.js';
import { GULLANE_NO2 } from './gullane2.js';
export const COURSES = [GULLANE_NO1, GULLANE_NO2];
export const getCourse = (id) => COURSES.find((c) => c.id === id) || COURSES[0];
