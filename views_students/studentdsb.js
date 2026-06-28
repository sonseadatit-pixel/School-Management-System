// student auth start
// =====================
// AUTH & SESSION CHECK
// =====================
const role = (sessionStorage.getItem("userRole") || "").toLowerCase();
const user = JSON.parse(sessionStorage.getItem("user"));

console.log("Current Role:", role);

if (role !== "student" || !user) {
  alert("Access Denied or session expired");
  window.location.href = "../login/login.html";
}

const page = window.location.pathname.split("/").pop();
let currentWeekStart;
let currentMonth = new Date();

if (page === "my_scheduled.html") {
  document.addEventListener("DOMContentLoaded", initStudentSchedule);
}

if (page === "gradebook.html") {
  document.addEventListener("DOMContentLoaded", initStudentGrades);
}

if (page === "attendance.html") {
  document.addEventListener("DOMContentLoaded", initStudentAttendance);
}

if (page === "announcements.html") {
  document.addEventListener("DOMContentLoaded", initStudentAnnouncements);
}
// student auth finish

// student dashboard start
// =====================
// INIT
// =====================
document.addEventListener("DOMContentLoaded", async () => {
  await ensureUserFullName();
  showGreeting();
  loadStats();
});

// =====================
// GREETING + FULL_NAME FETCH
// =====================
async function ensureUserFullName() {
  if (user.full_name && user.full_name !== 'User') return;
  const { data } = await supabaseClient
    .from("users")
    .select("full_name")
    .eq("user_id", user.user_id)
    .single();
  if (data?.full_name) {
    user.full_name = data.full_name;
    const stored = JSON.parse(sessionStorage.getItem("user") || "{}");
    stored.full_name = data.full_name;
    sessionStorage.setItem("user", JSON.stringify(stored));
  }
}

function showGreeting() {
  const el = document.getElementById("greeting");
  if (!el) return;

  const hour = new Date().getHours();
  const greet =
    hour < 12 ? "Good morning" :
    hour < 18 ? "Good afternoon" :
    "Good evening";

  el.innerText = `${greet}, ${user.full_name || "Student"}!`;
}

// =====================
// STATS (REAL DB)
// =====================
async function loadStats() {
  const elClasses = document.getElementById("statClasses");
  const elAttendance = document.getElementById("statAttendance");
  const elGPA = document.getElementById("statGPA");
  const elSubjects = document.getElementById("statSubjects");

  // 1) Get student_id
  const { data: student } = await supabaseClient
    .from("students")
    .select("student_id")
    .eq("user_id", user.user_id)
    .single();

  if (!student) {
    if (elClasses) elClasses.innerText = "—";
    if (elAttendance) elAttendance.innerText = "—";
    if (elGPA) elGPA.innerText = "—";
    if (elSubjects) elSubjects.innerText = "—";
    return;
  }

  // 2) Active enrollment
  const { data: enrollment } = await supabaseClient
    .from("enrollments")
    .select("class_id, academic_year_id, enrollment_id, section_id")
    .eq("student_id", student.student_id)
    .in("status", ["Active", "Approved", "Studying"])
    .maybeSingle();

  if (!enrollment) {
    if (elClasses) elClasses.innerText = "0";
    if (elAttendance) elAttendance.innerText = "—";
    if (elGPA) elGPA.innerText = "—";
    if (elSubjects) elSubjects.innerText = "0";
    return;
  }

  // 3) Classes today (count from schedules table)
  const todayName = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"][new Date().getDay()];
  const { data: csList } = await supabaseClient
    .from("class_subjects")
    .select("class_subject_id")
    .eq("class_id", enrollment.class_id);

  const csIds = (csList || []).map(cs => cs.class_subject_id);
  let classCount = 0;
  if (csIds.length) {
    const { data: todaySched } = await supabaseClient
      .from("schedules")
      .select("class_subject_id")
      .in("class_subject_id", csIds)
      .eq("day_of_week", todayName);
    classCount = todaySched?.length || 0;
  }
  if (elClasses) elClasses.innerText = classCount;
  const infoEl = document.getElementById("studentInfo");
  if (infoEl) {
    infoEl.innerText = classCount > 0
      ? `You have ${classCount} class${classCount > 1 ? "es" : ""} today.`
      : "No classes scheduled for today.";
  }

  // 4) Attendance rate
  const { data: attendanceRecs } = await supabaseClient
    .from("attendance")
    .select("status")
    .eq("student_id", student.student_id);

  if (attendanceRecs && attendanceRecs.length > 0) {
    const present = attendanceRecs.filter(r => r.status === "Present" || r.status === "Late").length;
    const rate = Math.round((present / attendanceRecs.length) * 100);
    if (elAttendance) elAttendance.innerText = `${rate}%`;
  } else {
    if (elAttendance) elAttendance.innerText = "—";
  }

  // 5) GPA from exam_results (average all scores)
  const { data: results } = await supabaseClient
    .from("exam_results")
    .select("score, subject_id, exam_id")
    .eq("student_id", student.student_id);

  if (results && results.length > 0) {
    // Average per subject (midterm + final averaged together)
    const subjectScores = {};
    results.forEach(r => {
      if (!subjectScores[r.subject_id]) subjectScores[r.subject_id] = [];
      subjectScores[r.subject_id].push(r.score);
    });
    let total = 0, count = 0;
    Object.values(subjectScores).forEach(scores => {
      total += scores.reduce((a, b) => a + b, 0) / scores.length;
      count++;
    });
    const overall = count > 0 ? total / count : 0;
    const gpa = (overall / 25).toFixed(2);
    if (elGPA) elGPA.innerText = gpa;
  } else {
    if (elGPA) elGPA.innerText = "—";
  }

  // 6) Subjects count from enrollment_subjects
  const { data: subjEnroll } = await supabaseClient
    .from("enrollment_subjects")
    .select("subject_id")
    .eq("enrollment_id", enrollment.enrollment_id);
  if (elSubjects) elSubjects.innerText = subjEnroll?.length || 0;

  // 7) Load exam countdown
  loadExamCountdown(enrollment.class_id);

  // 8) Load dashboard weekly schedule
  loadDashboardSchedule(enrollment.class_id, enrollment.section_id);

  // 9) Load academic standing
  loadAcademicStanding(student.student_id);
}

// =====================
// EXAM COUNTDOWN (REAL)
// =====================
async function loadExamCountdown(classId) {
  const timer = document.getElementById("countdownTimer");
  const titleEl = document.getElementById("examTitle");
  const dateEl = document.getElementById("examDate");
  if (!timer) return;

  const today = new Date().toISOString().split("T")[0];
  const { data: exams } = await supabaseClient
    .from("exams")
    .select("exam_id, exam_name, start_date, subject_id")
    .eq("class_id", classId)
    .gte("start_date", today)
    .order("start_date", { ascending: true })
    .limit(1);

  if (!exams || exams.length === 0) {
    if (titleEl) titleEl.innerText = "No upcoming exams";
    if (dateEl) dateEl.innerText = "—";
    timer.innerText = "—";
    return;
  }

  const exam = exams[0];

  // Get subject name
  const { data: subj } = await supabaseClient
    .from("subjects")
    .select("subject_name")
    .eq("subject_id", exam.subject_id)
    .single();

  const subjectName = subj?.subject_name || exam.exam_name || "Exam";
  const examDate = new Date(exam.start_date);

  if (titleEl) titleEl.innerText = subjectName;
  if (dateEl) dateEl.innerText = examDate.toLocaleDateString(undefined, {
    month: "long", day: "numeric", year: "numeric"
  });

  // Countdown interval
  setInterval(() => {
    const now = new Date();
    const diff = examDate - now;

    if (diff <= 0) {
      timer.innerText = "00 : 00 : 00 : 00";
      return;
    }

    const days = Math.floor(diff / (1000 * 60 * 60 * 24));
    const hrs = Math.floor((diff / (1000 * 60 * 60)) % 24);
    const mins = Math.floor((diff / (1000 * 60)) % 60);
    const secs = Math.floor((diff / 1000) % 60);

    timer.innerText =
      `${String(days).padStart(2, "0")} : ${String(hrs).padStart(2, "0")} : ${String(mins).padStart(2, "0")} : ${String(secs).padStart(2, "0")}`;
  }, 1000);
}

// =====================
// DASHBOARD WEEKLY SCHEDULE
// =====================
async function loadDashboardSchedule(classId, sectionId) {
  const container = document.getElementById("weeklySchedule");
  if (!container) return;

  const { data: classSubjects } = await supabaseClient
    .from("class_subjects")
    .select("class_subject_id, subject_id")
    .eq("class_id", classId);

  const csIds = (classSubjects || []).map(cs => cs.class_subject_id);
  const subIds = [...new Set((classSubjects || []).map(cs => cs.subject_id).filter(Boolean))];

  const [schedRes, subjRes, sectionRes] = await Promise.all([
    supabaseClient
      .from("schedules")
      .select("class_subject_id, day_of_week, start_time, end_time, room_name")
      .in("class_subject_id", csIds)
      .order("start_time", { ascending: true }),
    supabaseClient
      .from("subjects")
      .select("subject_id, subject_name")
      .in("subject_id", subIds.length ? subIds : [0]),
    sectionId
      ? supabaseClient.from("sections").select("section_name").eq("section_id", sectionId).single()
      : Promise.resolve({ data: null })
  ]);

  const schedules = schedRes.data || [];
  const subjectsData = subjRes.data || [];
  const section = sectionRes?.data;

  const subNameMap = {};
  subjectsData.forEach(s => { subNameMap[s.subject_id] = s.subject_name; });

  const csSubjectMap = {};
  (classSubjects || []).forEach(cs => {
    csSubjectMap[cs.class_subject_id] = subNameMap[cs.subject_id] || "Subject";
  });

  const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const normDay = d => (d || '').trim().toLowerCase();

  container.innerHTML = "";

  if (!schedules.length) {
    container.innerHTML = `<div class="col-12 text-muted text-center">No schedule set up yet.</div>`;
    return;
  }

  const table = document.createElement("table");
  table.className = "table table-sm table-bordered mb-0";
  const thead = document.createElement("thead");
  const headerRow = document.createElement("tr");
  headerRow.innerHTML = `<th class="text-center">Day</th><th>Subject</th><th>Time</th><th>Room</th>`;
  thead.appendChild(headerRow);
  table.appendChild(thead);
  const tbody = document.createElement("tbody");

  for (let d = 0; d < 7; d++) {
    const daySched = schedules.filter(s => normDay(s.day_of_week) === normDay(dayNames[d]));
    if (daySched.length === 0) {
      const row = tbody.insertRow();
      row.innerHTML = `
        <td class="text-center fw-semibold align-middle">${dayNames[d]}</td>
        <td colspan="3" class="text-muted">—</td>
      `;
      continue;
    }
    daySched.forEach((s, i) => {
      const row = tbody.insertRow();
      const subName = csSubjectMap[s.class_subject_id] || "Subject";
      const time = `${(s.start_time || "").slice(0, 5)} – ${(s.end_time || "").slice(0, 5)}`;
      const room = s.room_name || (section?.section_name || "—");
      if (i === 0) {
        row.innerHTML = `
          <td class="text-center fw-semibold align-middle" rowspan="${daySched.length}">${dayNames[d]}</td>
          <td>${subName}</td>
          <td class="small">${time}</td>
          <td class="small">${room}</td>
        `;
      } else {
        row.innerHTML = `
          <td>${subName}</td>
          <td class="small">${time}</td>
          <td class="small">${room}</td>
        `;
      }
    });
  }

  table.appendChild(tbody);
  container.appendChild(table);
}

// =====================
// ACADEMIC STANDING
// =====================
async function loadAcademicStanding(studentId) {
  const container = document.getElementById("academicStanding");
  if (!container) return;

  const { data: results } = await supabaseClient
    .from("exam_results")
    .select("score, subject_id")
    .eq("student_id", studentId);

  if (!results || results.length === 0) {
    container.innerHTML = `<div class="text-muted text-center py-3">No grades available yet.</div>`;
    return;
  }

  // Group scores by subject
  const subjectScores = {};
  results.forEach(r => {
    if (!subjectScores[r.subject_id]) subjectScores[r.subject_id] = [];
    subjectScores[r.subject_id].push(r.score);
  });

  const subIds = Object.keys(subjectScores).map(Number);
  const { data: subjectsData } = await supabaseClient
    .from("subjects")
    .select("subject_id, subject_name")
    .in("subject_id", subIds.length ? subIds : [0]);

  const subNameMap = {};
  (subjectsData || []).forEach(s => { subNameMap[s.subject_id] = s.subject_name; });

  const colors = ["bg-primary", "bg-success", "bg-info", "bg-warning", "bg-danger", "bg-secondary"];
  let colorIdx = 0;
  let overallTotal = 0;

  container.innerHTML = "";

  Object.entries(subjectScores).forEach(([sid, scores]) => {
    const avg = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
    overallTotal += avg;
    const subName = subNameMap[Number(sid)] || `Subject ${sid}`;
    const color = colors[colorIdx % colors.length];
    colorIdx++;

    container.innerHTML += `
      <div class="progress-item">
        <span>${subName}</span>
        <div class="progress">
          <div class="progress-bar ${color}" style="width:${avg}%">${avg}%</div>
        </div>
      </div>
    `;
  });

  const overallAvg = Math.round(overallTotal / Object.keys(subjectScores).length);
  // Insert overall average at the top
  const overallHtml = `
    <div class="progress-item">
      <span><strong>Overall Average</strong></span>
      <div class="progress">
        <div class="progress-bar bg-dark" style="width:${overallAvg}%">${overallAvg}%</div>
      </div>
    </div>
  `;
  container.innerHTML = overallHtml + container.innerHTML;
}

// student dashboard finish

// student my schedule start
// =====================
// STUDENT WEEKLY SCHEDULE
// =====================

function initStudentSchedule() {
  currentWeekStart = startOfWeek(new Date());
  showStudentName();
  loadWeeklySchedule();

  document.getElementById("prevWeek").onclick = () => {
    currentWeekStart.setDate(currentWeekStart.getDate() - 7);
    loadWeeklySchedule();
  };

  document.getElementById("nextWeek").onclick = () => {
    currentWeekStart.setDate(currentWeekStart.getDate() + 7);
    loadWeeklySchedule();
  };
}

// =====================
// STUDENT NAME
// =====================
function showStudentName() {
  const el = document.getElementById("studentName");
  if (el) el.innerText = `${user.full_name || "Student"} – My Schedule`;
}

// =====================
// LOAD WEEKLY SCHEDULE
// =====================
async function loadWeeklySchedule() {
  const body = document.getElementById("scheduleBody");
  body.innerHTML = "";

  const weekEnd = new Date(currentWeekStart);
  weekEnd.setDate(weekEnd.getDate() + 6);

  document.getElementById("weekRange").innerText =
    `${formatDate(currentWeekStart)} – ${formatDate(weekEnd)}`;

  // 1️⃣ student_id
  const { data: student } = await supabaseClient
    .from("students")
    .select("student_id")
    .eq("user_id", user.user_id)
    .single();

  if (!student) {
    body.innerHTML = `<tr><td colspan="8">Student not found</td></tr>`;
    return;
  }

  // 2️⃣ enrollment
  const { data: enrollment } = await supabaseClient
    .from("enrollments")
    .select("class_id, academic_year_id, enrollment_id")
    .eq("student_id", student.student_id)
    .in("status", ["Active", "Approved", "Studying"])
    .maybeSingle();

  if (!enrollment) {
    body.innerHTML = `<tr><td colspan="8">No active class</td></tr>`;
    return;
  }

  // academic year dates
  const { data: year } = await supabaseClient
    .from("academic_years")
    .select("start_date, end_date")
    .eq("academic_year_id", enrollment.academic_year_id)
    .single();

  document.getElementById("classStart").innerText = year.start_date;
  document.getElementById("classEnd").innerText = year.end_date;

  // 3️⃣ get all class_subject_ids for this class
  const { data: classSubjects } = await supabaseClient
    .from("class_subjects")
    .select("class_subject_id, subject_id")
    .eq("class_id", enrollment.class_id);

  const csIds = (classSubjects || []).map(cs => cs.class_subject_id);
  const subIds = [...new Set((classSubjects || []).map(cs => cs.subject_id).filter(Boolean))];

  // 4️⃣ schedule from schedules table
  const dayNames = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
  const { data: schedules } = await supabaseClient
    .from("schedules")
    .select("class_subject_id, day_of_week, start_time, end_time, room_name")
    .in("class_subject_id", csIds)
    .order("start_time", { ascending: true });

  // 5️⃣ subject names
  const { data: subjectsData } = await supabaseClient
    .from("subjects")
    .select("subject_id, subject_name")
    .in("subject_id", subIds.length ? subIds : [0]);

  const subNameMap = {};
  (subjectsData || []).forEach(s => { subNameMap[s.subject_id] = s.subject_name; });

  // Build maps
  const csSubjectMap = {};
  const csSubjectIdMap = {};
  (classSubjects || []).forEach(cs => {
    csSubjectMap[cs.class_subject_id] = subNameMap[cs.subject_id] || "Subject";
    csSubjectIdMap[cs.class_subject_id] = cs.subject_id;
  });

  if (!schedules || !schedules.length) {
    body.innerHTML = `<tr><td colspan="8" class="text-muted text-center">No schedule set up for your class yet.</td></tr>`;
    return;
  }

  // 6️⃣ exams (fix column name: teacher stores start_date, not exam_date)
  const { data: exams } = await supabaseClient
    .from("exams")
    .select("start_date, subject_id")
    .eq("class_id", enrollment.class_id)
    .gte("start_date", currentWeekStart.toISOString().split("T")[0])
    .lte("start_date", weekEnd.toISOString().split("T")[0]);

  renderSchedule(body, schedules, csSubjectMap, csSubjectIdMap, exams);
}

// =====================
// RENDER TABLE
// =====================
function renderSchedule(body, schedules, csSubjectMap, csSubjectIdMap, exams) {
  const dayNames = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
  const times = [...new Set((schedules || []).map(s => `${s.start_time}-${s.end_time}`))];
  const normDay = d => (d || '').trim().toLowerCase();

  times.forEach(time => {
    const tr = document.createElement("tr");
    const displayTime = time.split("-").map(t => t.slice(0, 5)).join(" – ");
    tr.innerHTML = `<td class="time-cell">${displayTime}</td>`;

    for (let d = 0; d < 7; d++) {
      const cellDate = new Date(currentWeekStart);
      cellDate.setDate(cellDate.getDate() + d);

      const match = (schedules || []).find(s =>
        normDay(s.day_of_week) === normDay(dayNames[d]) &&
        `${s.start_time}-${s.end_time}` === time
      );

      if (!match) {
        tr.innerHTML += `<td></td>`;
        continue;
      }

      const subId = csSubjectIdMap[match.class_subject_id];
      const isExam = (exams || []).some(e =>
        new Date(e.start_date).toDateString() === cellDate.toDateString() &&
        e.subject_id === subId
      );

      const subjectName = csSubjectMap[match.class_subject_id] || "Subject";
      const timeStr = `${(match.start_time || "").slice(0, 5)} – ${(match.end_time || "").slice(0, 5)}`;
      const room = match.room_name || "";

      tr.innerHTML += `
        <td class="schedule-cell ${isExam ? "exam-day" : ""}">
          <div class="schedule-card">
            <div class="sched-subject">${subjectName}</div>
            <div class="sched-time"><i class="bi bi-clock"></i> ${timeStr}</div>
            ${room ? `<div class="sched-room"><i class="bi bi-geo-alt"></i> ${room}</div>` : ''}
          </div>
        </td>
      `;
    }

    body.appendChild(tr);
  });
}

// =====================
// HELPERS
// =====================
function startOfWeek(date) {
  const d = new Date(date);
  const day = d.getDay() || 7;
  d.setDate(d.getDate() - day + 1);
  d.setHours(0,0,0,0);
  return d;
}

function formatDate(d) {
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
// =====================
// STUDENT GRADES PAGE
// =====================
function getGradeClass(grade) {
  const map = {
    "A+": "grade-aplus", "A": "grade-a", "A-": "grade-aminus",
    "B+": "grade-bplus", "B": "grade-b", "B-": "grade-bminus",
    "C+": "grade-cplus", "C": "grade-c", "C-": "grade-cminus",
    "D": "grade-d", "F": "grade-f"
  };
  return map[grade] || "grade-f";
}

function scoreToGrade(score) {
  if (score >= 97) return "A+";
  if (score >= 93) return "A";
  if (score >= 90) return "A-";
  if (score >= 87) return "B+";
  if (score >= 83) return "B";
  if (score >= 80) return "B-";
  if (score >= 77) return "C+";
  if (score >= 73) return "C";
  if (score >= 70) return "C-";
  if (score >= 60) return "D";
  return "F";
}

// student my schedule finish

// student grades start
function initStudentGrades() {
  loadStudentGrades();
}

// =====================
// LOAD GRADES
// =====================
async function loadStudentGrades() {
  const container = document.getElementById("gradeList");
  if (!container) return;

  container.innerHTML = "";

  // 1️⃣ Get student_id
  const { data: student } = await supabaseClient
    .from("students")
    .select("student_id")
    .eq("user_id", user.user_id)
    .single();

  if (!student) {
    container.innerHTML = `<div class="text-muted">Student record not found</div>`;
    return;
  }

  // 2️⃣ Active enrollment
  const { data: enrollment } = await supabaseClient
    .from("enrollments")
    .select("academic_year_id, enrollment_id")
    .eq("student_id", student.student_id)
    .in("status", ["Active", "Approved", "Studying"])
    .maybeSingle();

  if (!enrollment) {
    container.innerHTML = `<div class="text-muted">No active enrollment</div>`;
    return;
  }

  // Academic year info
  const { data: year } = await supabaseClient
    .from("academic_years")
    .select("year_name")
    .eq("academic_year_id", enrollment.academic_year_id)
    .single();

  document.getElementById("academicYearText").innerText =
    `Academic Year ${year.year_name}`;

  // 3️⃣ Exam results — join with exams table to get exam type by name
  const { data: results } = await supabaseClient
    .from("exam_results")
    .select(`
      score,
      exam_id,
      subject_id,
      subjects (subject_name)
    `)
    .eq("student_id", student.student_id);

  if (!results || results.length === 0) {
    container.innerHTML = `<div class="text-muted">No grades available</div>`;
    return;
  }

  // Get exam names to determine Midterm vs Final
  const examIds = [...new Set(results.map(r => r.exam_id).filter(Boolean))];
  const { data: exams } = examIds.length
    ? await supabaseClient.from("exams").select("exam_id, exam_name").in("exam_id", examIds)
    : { data: [] };

  const examTypeMap = {};
  (exams || []).forEach(e => {
    const name = e.exam_name?.toLowerCase() || "";
    if (name.includes("midterm") || name.includes("mid-term") || name.includes("mid term")) {
      examTypeMap[e.exam_id] = "Midterm";
    } else if (name.includes("final")) {
      examTypeMap[e.exam_id] = "Final";
    }
  });

  // Group by subject
  const subjects = {};

  results.forEach(r => {
    const name = r.subjects?.subject_name || "Unknown";
    if (!subjects[name]) {
      subjects[name] = { midterm: null, final: null };
    }
    const type = examTypeMap[r.exam_id];
    if (type === "Midterm") subjects[name].midterm = r.score;
    if (type === "Final") subjects[name].final = r.score;
  });

  // Stats
  let total = 0;
  let highest = 0;
  let count = 0;

  Object.entries(subjects).forEach(([subject, data]) => {
    const mid = data.midterm ?? 0;
    const fin = data.final ?? 0;
    const avg = Math.round((mid + fin) / 2);
    const grade = scoreToGrade(avg);

    highest = Math.max(highest, avg);
    total += avg;
    count++;

    container.innerHTML += `
      <div class="subject-grade">
        <div>
          <h6>${subject}</h6>
        </div>

        <div class="scores">
          <span>Mid: ${mid ?? "—"}</span>
          <span>Final: ${fin ?? "—"}</span>
          <strong>${avg}%</strong>
          <span class="grade-badge ${getGradeClass(grade)}">${grade}</span>
        </div>
      </div>
    `;
  });

  // Summary
  const overall = Math.round(total / count);
  const overallGrade = scoreToGrade(overall);
  document.getElementById("overallAverage").innerHTML = `${overall}% <span class="grade-badge ${getGradeClass(overallGrade)}" style="vertical-align:middle;margin-left:6px">${overallGrade}</span>`;
  document.getElementById("highestGrade").innerText = `${highest}%`;
  document.getElementById("subjectCount").innerText = count;

  // GPA (simple mapping)
  const gpa = (overall / 25).toFixed(2);
  document.getElementById("gpaValue").innerText = gpa;
}

// student grades finish

// student attendance start
// =====================
// STUDENT ATTENDANCE OVERVIEW
// =====================

function initStudentAttendance() {
  loadAttendanceOverview();

  document.getElementById("prevMonth").onclick = () => {
    currentMonth.setMonth(currentMonth.getMonth() - 1);
    loadAttendanceOverview();
  };

  document.getElementById("nextMonth").onclick = () => {
    currentMonth.setMonth(currentMonth.getMonth() + 1);
    loadAttendanceOverview();
  };
}

// =====================
// LOAD ATTENDANCE
// =====================
async function loadAttendanceOverview() {
  const cal = document.getElementById("calendarDays");
  cal.innerHTML = "";

  const monthLabel = document.getElementById("monthLabel");
  monthLabel.innerText = currentMonth.toLocaleDateString(undefined, {
    month: "long",
    year: "numeric"
  });

  // 1️⃣ student_id
  const { data: student } = await supabaseClient
    .from("students")
    .select("student_id")
    .eq("user_id", user.user_id)
    .single();

  if (!student) return;

  // 2️⃣ enrollment → academic year
  const { data: enrollment } = await supabaseClient
    .from("enrollments")
    .select("academic_year_id, enrollment_id")
    .eq("student_id", student.student_id)
    .in("status", ["Active", "Approved", "Studying"])
    .maybeSingle();

  if (!enrollment) return;

  const { data: year } = await supabaseClient
    .from("academic_years")
    .select("year_name")
    .eq("academic_year_id", enrollment.academic_year_id)
    .single();

  document.getElementById("attendanceTerm").innerText =
    `Academic Year ${year.year_name}`;

  // 3️⃣ month range
  const start = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), 1);
  const end = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 0);

  // 4️⃣ attendance records
  const { data: records } = await supabaseClient
    .from("attendance")
    .select("attendance_date, status")
    .eq("student_id", student.student_id)
    .gte("attendance_date", start.toISOString().split("T")[0])
    .lte("attendance_date", end.toISOString().split("T")[0]);

  // Summary
  const present = records.filter(r => r.status === "Present" || r.status === "Late").length;
  const absent = records.filter(r => r.status === "Absent").length;
  const late = records.filter(r => r.status === "Late").length;

  const total = records.length || 1;
  const rate = Math.round((present / total) * 100);

  document.getElementById("attPresent").innerText = present;
  document.getElementById("attAbsent").innerText = absent;
  document.getElementById("attLate").innerText = late;
  document.getElementById("attRate").innerText = `${rate}%`;

  renderCalendar(start, records);
}

// =====================
// RENDER CALENDAR
// =====================
function renderCalendar(start, records) {
  const cal = document.getElementById("calendarDays");
  cal.innerHTML = "";

  const firstDay = start.getDay();
  const daysInMonth = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();

  for (let i = 0; i < firstDay; i++) {
    cal.innerHTML += `<div class="calendar-cell empty"></div>`;
  }

  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = `${start.getFullYear()}-${String(start.getMonth()+1).padStart(2,"0")}-${String(d).padStart(2,"0")}`;
    const rec = records.find(r => r.attendance_date === dateStr);

    const cls = rec
      ? rec.status.toLowerCase()
      : "";

    cal.innerHTML += `
      <div class="calendar-cell ${cls}"
        onclick="showDayDetail('${dateStr}','${rec?.status || "No record"}')">
        ${d}
      </div>
    `;
  }
}

// =====================
// DAY DETAIL
// =====================
function showDayDetail(date, status) {
  document.getElementById("dayDetail").innerText =
    `${date}: ${status}`;
}

// student attendance finish

// student announcements start
// =====================
// STUDENT ANNOUNCEMENTS
// =====================
function initStudentAnnouncements() {
  loadStudentAnnouncements();

  document.getElementById("announcementSearch")?.addEventListener("input", e => {
    filterAnnouncements(e.target.value);
  });
}

// =====================
// LOAD ANNOUNCEMENTS
// =====================
async function loadStudentAnnouncements() {
  const list = document.getElementById("announcementList");
  if (!list) return;

  list.innerHTML = "";

  // Fetch announcements + users separately to avoid join issues
  const [annRes, usersRes, rolesRes] = await Promise.all([
    supabaseClient
      .from("announcements")
      .select("announcement_id, title, message, created_at, created_by, target_role")
      .order("created_at", { ascending: false }),
    supabaseClient.from("users").select("user_id, full_name, role_id"),
    supabaseClient.from("roles").select("role_id, role_name")
  ]);

  if (annRes.error || !annRes.data) {
    list.innerHTML = `<div class="text-muted">No announcements available</div>`;
    console.error(annRes.error);
    return;
  }

  const roleMap = {};
  if (rolesRes.data) rolesRes.data.forEach(r => roleMap[r.role_id] = r.role_name);

  const userMap = {};
  if (usersRes.data) usersRes.data.forEach(u => userMap[u.user_id] = u.full_name);

  // Filter for student-targeted announcements
  let announcements = annRes.data.filter(a =>
    a.target_role === "Student" || a.target_role === "All"
  );

  // Attach user info
  announcements.forEach(a => {
    const u = usersRes.data?.find(u => u.user_id === a.created_by);
    a._creatorName = u?.full_name || "Unknown";
    a._creatorRole = u ? (roleMap[u.role_id] || "") : "";
  });

  if (!announcements.length) {
    list.innerHTML = `<div class="text-muted">No announcements available</div>`;
    return;
  }

  window._studentAnnouncements = announcements;

  renderAnnouncements(announcements);
}

// =====================
// RENDER
// =====================
function renderAnnouncements(items) {
  const list = document.getElementById("announcementList");
  list.innerHTML = "";

  items.forEach(a => {
    const creator = a._creatorName || "Unknown";
    const role = a._creatorRole || "";

    list.innerHTML += `
      <div class="announcement-card">
        <div class="announcement-header">
          <span class="badge ${getCategoryBadge(a.category)}">
            ${a.category || "General"}
          </span>
          <small class="text-muted">
            ${formatDate(a.created_at)}
          </small>
        </div>

        <h6>${a.title}</h6>
        <p>${a.message || ""}</p>

        <small class="text-muted">
          Created by ${creator}${role ? ` (${role})` : ""}
        </small>
      </div>
    `;
  });
}

// =====================
// FILTER
// =====================
function filterAnnouncements(keyword) {
  const filtered = window._studentAnnouncements.filter(a =>
    (a.title || "").toLowerCase().includes(keyword.toLowerCase()) ||
    (a.message || "").toLowerCase().includes(keyword.toLowerCase())
  );

  renderAnnouncements(filtered);
}

// =====================
// HELPERS
// =====================
function getCategoryBadge(category) {
  switch (category) {
    case "Academic":
      return "bg-primary-subtle text-primary";
    case "Event":
      return "bg-success-subtle text-success";
    default:
      return "bg-secondary-subtle text-secondary";
  }
}

function formatDate(date) {
  return new Date(date).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric"
  });
}
// student announcements finish
``