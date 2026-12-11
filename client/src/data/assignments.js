// Bundled copy of server/data/assignments.json, so the form works on
// GitHub Pages even when the Node backend is offline. The backend remains
// the source of truth when it is online and overrides this data on load.
// Regenerate this file from server/data/assignments.json if assignments
// change. No em dashes anywhere in the UI text.
export const AREAS = [{"description": "Accuracy, efficiency, and attention to detail.", "key": "workQuality", "label": "Work Quality"}, {"description": "Completing tasks on time and meeting deadlines.", "key": "productivity", "label": "Productivity"}, {"description": "Clarity, responsiveness, and collaboration with colleagues.", "key": "communication", "label": "Communication"}, {"description": "Identifying and resolving issues effectively.", "key": "problemSolving", "label": "Problem-Solving"}, {"description": "Cooperation, adaptability, and support for colleagues.", "key": "teamwork", "label": "Teamwork"}, {"description": "Attitude, accountability, and adherence to company policies.", "key": "professionalism", "label": "Professionalism"}, {"description": "Prioritizing tasks, organizing work, and planning ahead.", "key": "planning", "label": "Planning"}];
export const SCALE = {"1": "Poor", "2": "Needs Improvement", "3": "Satisfactory", "4": "Good", "5": "Excellent"};
export const MANAGERS = [{"email": "haya.saeed@xpertdigital.co", "employees": ["Karthik Gopalakrishnan", "Vignesh Mariyappan", "Mehroz Ahmed", "Syed Muhammad Mehrosh", "Muhammad Hasan Rizvi", "Deepak", "Kanwal Khan", "Muhammad Umer", "Syed Muhammad Ahmer", "Umair Hashmi", "Hunain Afzal"], "name": "Balaji Anbanathan"}, {"email": "haya.saeed@xpertdigital.co", "employees": ["Yusra Patel"], "name": "Tanveer Pathan"}, {"email": "haya.saeed@xpertdigital.co", "employees": ["Fazal Ali Syed"], "name": "Rashid Cheema"}, {"email": "sadia.jamal@xpertdigital.co", "employees": ["Sadia Khan", "Afrah Zareen", "Sobia Qureshi", "Sadia Shafqat Khan"], "name": "Fazal Ali Syed"}, {"email": "haya.saeed@xpertdigital.co", "employees": ["Zainab Ali"], "name": "Ramzi Rizvan"}, {"email": "haya.saeed@xpertdigital.co", "employees": ["Abdus Sami"], "name": "Suhaid Mangalayi"}, {"email": "haya.saeed@xpertdigital.co", "employees": ["Sushant Bhargavan", "Javeria Arshad", "Asad Amin", "Swaleh Alam", "Syed Muhammad Shajeel Kamal"], "name": "Archana"}, {"email": "haya.saeed@xpertdigital.co", "employees": ["Muhammad Zain Ul Abideen", "Muhammad Haris Muccadam", "Syed Minhaj", "Hamza Siddiqui", "Jibran Jaffry"], "name": "Deepak Chougule", "sib": true}, {"email": "haya.saeed@xpertdigital.co", "employees": ["Wijdan Khalid"], "name": "Wasfi"}];
export const DEFAULT_MANAGER = 'Fazal Ali Syed';
export const DEFAULT_MONTH = '2026-12';
export const MONTHS = ['2026-11', '2026-12', '2027-01', '2027-04'];
export const SIB_MONTHS = [1, 4, 7, 10];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export function monthLabel(key) { const [y, m] = key.split('-').map(Number); return `${MONTH_NAMES[m - 1]} ${y}`; }
export function reviewKey(monthKey, manager, employee) { return `${monthKey}|${manager}|${employee}`; }
export function isSibMonth(monthKey) { return SIB_MONTHS.includes(Number(monthKey.split('-')[1])); }
export function managersForMonth(monthKey) { return MANAGERS.filter((m) => !(m.sib && !isSibMonth(monthKey))); }
export function assignmentFor(managerName, monthKey) {
  const m = managersForMonth(monthKey).find((x) => x.name === managerName) || MANAGERS.find((x) => x.name === managerName);
  return { manager: managerName, managerEmail: m ? m.email : '', sib: Boolean(m && m.sib), reviewMonth: monthLabel(monthKey), reviewMonthKey: monthKey, employees: m ? m.employees : [], areas: AREAS, scale: SCALE };
}
