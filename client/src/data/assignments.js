// Static form constants only: the 7 rating areas, scale and month list.
// Managers and assignments are NOT bundled here any more. They come from
// the central database through /api/assignments on the same Vercel
// domain, so an Admin change shows for everyone with no redeploy.
// No em dashes anywhere in the UI text.
export const AREAS = [{"description": "Accuracy, efficiency, and attention to detail.", "key": "workQuality", "label": "Work Quality"}, {"description": "Completing tasks on time and meeting deadlines.", "key": "productivity", "label": "Productivity"}, {"description": "Clarity, responsiveness, and collaboration with colleagues.", "key": "communication", "label": "Communication"}, {"description": "Identifying and resolving issues effectively.", "key": "problemSolving", "label": "Problem-Solving"}, {"description": "Cooperation, adaptability, and support for colleagues.", "key": "teamwork", "label": "Teamwork"}, {"description": "Attitude, accountability, and adherence to company policies.", "key": "professionalism", "label": "Professionalism"}, {"description": "Prioritizing tasks, organizing work, and planning ahead.", "key": "planning", "label": "Planning"}];
export const SCALE = {"1": "Poor", "2": "Needs Improvement", "3": "Satisfactory", "4": "Good", "5": "Excellent"};
export const DEFAULT_MANAGER = 'Fazal Ali Syed';
export const DEFAULT_MONTH = '2026-12';
export const MONTHS = ['2026-11', '2026-12', '2027-01', '2027-04'];
export const SIB_MONTHS = [1, 4, 7, 10];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export function monthLabel(key) { const [y, m] = key.split('-').map(Number); return `${MONTH_NAMES[m - 1]} ${y}`; }
export function reviewKey(monthKey, manager, employee) { return `${monthKey}|${manager}|${employee}`; }
export function isSibMonth(monthKey) { return SIB_MONTHS.includes(Number(monthKey.split('-')[1])); }
