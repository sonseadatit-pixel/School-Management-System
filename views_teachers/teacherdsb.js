// =====================
// AUTH & SESSION CHECK
// =====================
const role = (sessionStorage.getItem("userRole") || "").toLowerCase();
const user = JSON.parse(sessionStorage.getItem("user"));

console.log("Current Role:", role);

if (role !== "teacher" || !user || !user.user_id) {
  alert("Access Denied or session expired");
  window.location.href = "../login/login.html";
}

let teacherIds = [];

async function resolveTeacherIds() {
  try {
    const { data } = await supabaseClient
      .from("teachers")
      .select("teacher_id")
      .eq("user_id", user.user_id);
    teacherIds = (data || []).map(t => t.teacher_id);
  } catch {
    teacherIds = [];
  }
  return teacherIds;
}

function byTeacher(query, column) {
  const col = column || "teacher_id";
  if (!teacherIds.length) return query;
  if (teacherIds.length === 1) return query.eq(col, teacherIds[0]);
  return query.in(col, teacherIds);
}
 // PAGE ROUTER
 document.addEventListener("DOMContentLoaded", async () => {
  const page = window.location.pathname.split("/").pop();
  console.log("Teacher page:", page);

  await resolveTeacherIds();

  if (page === "index.html") {
    initTeacherDashboard();
  }

  if (page === "my_class.html") {
    initMyClasses();
  }

  if (page === "attendance.html") {
    initTeacherAttendance();
  }

  if (page === "gradebook.html") {
    initGradebook();
  }

  if (page === "exam-schedule.html") {
    initExamSchedule();
  }
});
 // DASHBOARD PAGE
 function initTeacherDashboard() {
  safeGreeting();
  loadStats();
  loadTodayClasses();
  loadRecentGrades();
  loadAtRiskStudents();
}

function safeGreeting() {
  const elGreeting = document.getElementById("greeting");
  const elToday = document.getElementById("todayInfo");
  if (!elGreeting || !elToday) return;

  const hours = new Date().getHours();
  const greet =
    hours < 12 ? "Good morning" :
    hours < 18 ? "Good afternoon" :
    "Good evening";

  elGreeting.innerText = `${greet}, ${user.full_name || "Teacher"}`;
  elToday.innerText = new Date().toDateString();

  const sidebarName = document.getElementById("sidebarName");
  const sidebarEmail = document.getElementById("sidebarEmail");
  const avatarInit = document.getElementById("avatarInitial");
  if (sidebarName) sidebarName.innerText = user.full_name || "Teacher";
  if (sidebarEmail) sidebarEmail.innerText = user.email || "";
  if (avatarInit) avatarInit.innerText = (user.full_name || "T").charAt(0).toUpperCase();
}

async function loadStats() {
  try {
    if (!teacherIds.length) return;
    const classIds = await getTeacherClassIds();

    setText("statClasses", classIds.length);

    if (classIds.length) {
      const { data: enrollData, count } = await supabaseClient
        .from("enrollments")
        .select("student_id", { count: "exact", head: true })
        .in("class_id", classIds)
        .in("status", ["Active", "Approved"]);
      setText("statStudents", count || 0);

      const { data: attData } = await supabaseClient
        .from("attendance")
        .select("status")
        .in("class_id", classIds);

      if (attData && attData.length) {
        const presentCount = attData.filter(r => r.status === "Present" || r.status === "Late").length;
        setText("statAttendance", Math.round((presentCount / attData.length) * 100) + "%");
      } else {
        setText("statAttendance", "—");
      }

      const studentIds = (enrollData || []).map(e => e.student_id);
      if (studentIds.length) {
        const { data: gradeData } = await supabaseClient
          .from("exam_results")
          .select("score")
          .in("student_id", studentIds);
        if (gradeData && gradeData.length) {
          const avg = gradeData.reduce((s, r) => s + Number(r.score || 0), 0) / gradeData.length;
          setText("statGrade", Math.round(avg) + "%");
        } else {
          setText("statGrade", "—");
        }
      } else {
        setText("statGrade", "—");
      }
    } else {
      setText("statStudents", 0);
      setText("statAttendance", "—");
      setText("statGrade", "—");
    }
  } catch (err) {
    console.error("Dashboard stats error:", err);
  }
}

function setText(id, val) {
  const el = document.getElementById(id);
  if (el) el.innerText = val;
}

async function loadTodayClasses() {
  const container = document.getElementById("todayClasses");
  if (!container) return;

  try {
    const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    const todayName = dayNames[new Date().getDay()];

    const [csDataRes, hrRes] = await Promise.all([
      supabaseClient
        .from("class_subjects")
        .select("class_subject_id, subject_id, class_id")
        .in("teacher_id", teacherIds.length ? teacherIds : [0]),
      supabaseClient
        .from("classes")
        .select("class_id")
        .in("teacher_id", teacherIds.length ? teacherIds : [0])
    ]);

    const csData = csDataRes.data || [];
    const homeroomIds = (hrRes.data || []).map(c => c.class_id);
    const existingClassIds = new Set(csData.map(c => c.class_id));
    const extraHomeroom = homeroomIds.filter(id => !existingClassIds.has(id)).map(id => ({
      class_subject_id: null, subject_id: null, class_id: id, _homeroom: true
    }));
    const allData = [...csData, ...extraHomeroom];

    if (!allData.length) {
      container.innerHTML = `
        <div class="text-center text-muted py-5">
          <i class="bi bi-calendar3 display-6 d-block mb-3 opacity-50"></i>
          <p class="mb-0">No classes assigned to you.</p>
        </div>
      `;
      return;
    }

    const csIds = allData.filter(c => c.class_subject_id).map(c => c.class_subject_id);
    const clsIds = [...new Set(allData.map(c => c.class_id))];
    const subIds = [...new Set(allData.filter(c => c.subject_id).map(c => c.subject_id))];

    const [schedRes, clsRes, subRes] = await Promise.all([
      supabaseClient
        .from("schedules")
        .select("class_subject_id, start_time, end_time, room_name")
        .in("class_subject_id", csIds)
        .eq("day_of_week", todayName)
        .order("start_time", { ascending: true }),
      supabaseClient.from("classes").select("class_id, class_name").in("class_id", clsIds),
      supabaseClient.from("subjects").select("subject_id, subject_name").in("subject_id", subIds)
    ]);

    const clsNameMap = {};
    (clsRes.data || []).forEach(cl => { clsNameMap[cl.class_id] = cl.class_name; });
    const subNameMap = {};
    (subRes.data || []).forEach(sb => { subNameMap[sb.subject_id] = sb.subject_name; });

    const schedMap = {};
    (schedRes.data || []).forEach(s => {
      schedMap[s.class_subject_id] = s;
    });

    container.innerHTML = allData.map(c => {
      if (c._homeroom) {
        return `
          <div class="schedule-item">
            <div class="time-badge"><i class="bi bi-house-door"></i></div>
            <div>
              <div class="subject-name">Class</div>
              <div class="class-name">${clsNameMap[c.class_id] || ""}</div>
            </div>
          </div>
        `;
      }
      const sched = schedMap[c.class_subject_id];
      if (sched) {
        const time = sched.start_time ? sched.start_time.slice(0, 5) + " - " + (sched.end_time ? sched.end_time.slice(0, 5) : "") : "All day";
        return `
          <div class="schedule-item">
            <div class="time-badge">${time}</div>
            <div>
              <div class="subject-name">${subNameMap[c.subject_id] || "Subject"}</div>
              <div class="class-name">${clsNameMap[c.class_id] || ""}${sched.room_name ? " · " + sched.room_name : ""}</div>
            </div>
          </div>
        `;
      }
      return `
        <div class="schedule-item">
          <div class="time-badge"><i class="bi bi-clock me-1"></i>TBD</div>
          <div>
            <div class="subject-name">${subNameMap[c.subject_id] || "Subject"}</div>
            <div class="class-name">${clsNameMap[c.class_id] || ""}</div>
          </div>
        </div>
      `;
    }).join("");
  } catch (err) {
    console.error("loadTodayClasses error:", err);
    container.innerHTML = `
      <div class="text-center text-muted py-5">
        <i class="bi bi-calendar3 display-6 d-block mb-3 opacity-50"></i>
        <p class="mb-0">No classes scheduled for today.</p>
      </div>
    `;
  }
}

async function loadRecentGrades() {
  const container = document.getElementById("recentGrades");
  if (!container) return;

  try {
    const classIds = await getTeacherClassIds();
    if (!classIds.length) {
      container.innerHTML = `
        <div class="text-center text-muted py-4">
          <i class="bi bi-pencil-square display-6 d-block mb-3 opacity-50"></i>
          <p class="mb-0">No grades have been entered yet.</p>
          <small>Go to Gradebook to input student scores.</small>
        </div>
      `;
      return;
    }

    const { data: enrollData } = await supabaseClient
      .from("enrollments")
      .select("student_id")
      .in("class_id", classIds)
      .in("status", ["Active", "Approved"]);

    const studentIds = (enrollData || []).map(e => e.student_id);
    if (!studentIds.length) {
      container.innerHTML = `
        <div class="text-center text-muted py-4">
          <i class="bi bi-pencil-square display-6 d-block mb-3 opacity-50"></i>
          <p class="mb-0">No students enrolled in your classes yet.</p>
        </div>
      `;
      return;
    }

    const { data: examData } = await supabaseClient
      .from("exam_results")
      .select("score, student_id, subject_id")
      .in("student_id", studentIds)
      .order("result_id", { ascending: false })
      .limit(10);

    if (!examData || !examData.length) {
      container.innerHTML = `
        <div class="text-center text-muted py-4">
          <i class="bi bi-pencil-square display-6 d-block mb-3 opacity-50"></i>
          <p class="mb-0">No grades have been entered yet.</p>
          <small>Go to Gradebook to input student scores.</small>
        </div>
      `;
      return;
    }

    const rStudentIds = [...new Set(examData.map(r => r.student_id).filter(Boolean))];
    const rSubjectIds = [...new Set(examData.map(r => r.subject_id).filter(Boolean))];
    const [rStuRes, rSubRes] = await Promise.all([
      supabaseClient.from("students").select("student_id, user_id").in("student_id", rStudentIds),
      supabaseClient.from("subjects").select("subject_id, subject_name").in("subject_id", rSubjectIds)
    ]);

    const rStuUserIds = (rStuRes.data || []).map(s => s.user_id).filter(Boolean);
    const rUserMap = {};
    if (rStuUserIds.length) {
      const { data: rUsers } = await supabaseClient
        .from("users")
        .select("user_id, full_name")
        .in("user_id", rStuUserIds);
      (rUsers || []).forEach(u => { rUserMap[u.user_id] = u.full_name; });
    }

    const rStudentNameMap = {};
    (rStuRes.data || []).forEach(s => {
      if (s.user_id && rUserMap[s.user_id]) {
        rStudentNameMap[s.student_id] = rUserMap[s.user_id];
      }
    });

    const rSubjectNameMap = {};
    (rSubRes.data || []).forEach(s => { rSubjectNameMap[s.subject_id] = s.subject_name; });

    container.innerHTML = examData.slice(0, 5).map(r => `
      <div class="d-flex justify-content-between align-items-center py-2 border-bottom border-light">
        <div>
          <div class="fw-medium">${rStudentNameMap[r.student_id] || "Student"}</div>
          <small class="text-muted">${rSubjectNameMap[r.subject_id] || ""}</small>
        </div>
        <span class="badge bg-${Number(r.score) >= 75 ? "success" : "danger"} rounded-pill px-3">${r.score}</span>
      </div>
    `).join("");
  } catch (err) {
    console.error("Recent grades error:", err);
  }
}

async function getTeacherClassIds() {
  try {
    const [csRes, clsRes] = await Promise.all([
      supabaseClient.from("class_subjects").select("class_id").in("teacher_id", teacherIds.length ? teacherIds : [0]),
      supabaseClient.from("classes").select("class_id").in("teacher_id", teacherIds.length ? teacherIds : [0])
    ]);
    const fromSubjects = (csRes.data || []).map(c => c.class_id);
    const fromClasses = (clsRes.data || []).map(c => c.class_id);
    return [...new Set([...fromSubjects, ...fromClasses])];
  } catch {
    return [];
  }
}

async function loadAtRiskStudents() {
  const container = document.getElementById("atRiskStudents");
  if (!container) return;

  try {
    const classIds = await getTeacherClassIds();
    if (!classIds.length) return;

    const { data: enrollData } = await supabaseClient
      .from("enrollments")
      .select("student_id")
      .in("class_id", classIds)
      .in("status", ["Active", "Approved"]);

    if (!enrollData || !enrollData.length) {
      container.innerHTML = `
        <div class="text-center text-muted py-4">
          <i class="bi bi-emoji-smile display-6 d-block mb-3 opacity-50"></i>
          <p class="mb-0">No students need attention right now.</p>
          <small>Low attendance or failing grades will appear here.</small>
        </div>
      `;
      return;
    }

    const studentIds = enrollData.map(e => e.student_id);

    const [stuRes, attendanceData, gradeData] = await Promise.all([
      supabaseClient.from("students").select("student_id, user_id").in("student_id", studentIds),
      supabaseClient.from("attendance").select("student_id, status").in("student_id", studentIds),
      supabaseClient.from("exam_results").select("student_id, score").in("student_id", studentIds)
    ]);

    const stuUserIds = (stuRes.data || []).map(s => s.user_id).filter(Boolean);
    const userMap = {};
    if (stuUserIds.length) {
      const { data: users } = await supabaseClient
        .from("users")
        .select("user_id, full_name")
        .in("user_id", stuUserIds);
      (users || []).forEach(u => { userMap[u.user_id] = u.full_name; });
    }

    const studentNameMap = {};
    (stuRes.data || []).forEach(s => {
      if (s.user_id && userMap[s.user_id]) {
        studentNameMap[s.student_id] = userMap[s.user_id];
      }
    });

    const riskStudents = [];
    const attMap = {};
    ((attendanceData || {}).data || attendanceData || []).forEach(a => {
      if (!attMap[a.student_id]) attMap[a.student_id] = [];
      attMap[a.student_id].push(a.status);
    });

    const gradeMap = {};
    ((gradeData || {}).data || gradeData || []).forEach(g => {
      if (!gradeMap[g.student_id]) gradeMap[g.student_id] = [];
      gradeMap[g.student_id].push(Number(g.score));
    });

    enrollData.forEach(e => {
      const sid = e.student_id;
      const name = studentNameMap[sid] || "Unknown";
      const attRecords = attMap[sid] || [];
      const grades = gradeMap[sid] || [];

      const presentCount = attRecords.filter(s => s === "Present" || s === "Late").length;
      const attRate = attRecords.length ? (presentCount / attRecords.length) * 100 : 100;
      const avgGrade = grades.length ? grades.reduce((a, b) => a + b, 0) / grades.length : null;

      if (attRate < 75 || (avgGrade !== null && avgGrade < 75)) {
        riskStudents.push({ name, attRate, avgGrade });
      }
    });

    if (!riskStudents.length) {
      container.innerHTML = `
        <div class="text-center text-muted py-4">
          <i class="bi bi-emoji-smile display-6 d-block mb-3 opacity-50"></i>
          <p class="mb-0">No students need attention right now.</p>
          <small>Low attendance or failing grades will appear here.</small>
        </div>
      `;
      return;
    }

    container.innerHTML = riskStudents.slice(0, 5).map(s => {
      const reason = [];
      if (s.attRate < 75) reason.push("Low attendance (" + Math.round(s.attRate) + "%)");
      if (s.avgGrade !== null && s.avgGrade < 75) reason.push("Failing grade (" + Math.round(s.avgGrade) + "%)");
      const isDanger = s.avgGrade !== null && s.avgGrade < 70;
      return `
        <div class="risk-item ${isDanger ? "danger" : ""}">
          <div>
            <div class="risk-name">${s.name}</div>
            <small class="text-muted">${reason.join(", ")}</small>
          </div>
          <span class="risk-badge badge bg-${isDanger ? "danger" : "warning"}">${isDanger ? "Critical" : "Warning"}</span>
        </div>
      `;
    }).join("");
  } catch (err) {
    console.error("At-risk students error:", err);
  }
}

// =====================
// MY CLASSES PAGE
// =====================
let currentClassId = null;
let currentClassName = "";

function initMyClasses() {
  loadMyClasses();
}

async function loadMyClasses() {
  const list = document.getElementById("classList");
  if (!list) return;

  const [csRes, hrRes] = await Promise.all([
    supabaseClient.from("class_subjects").select("class_subject_id, class_id, subject_id").in("teacher_id", teacherIds.length ? teacherIds : [0]),
    supabaseClient.from("classes").select("class_id").in("teacher_id", teacherIds.length ? teacherIds : [0])
  ]);

  const csData = csRes.data || [];
  const homeroomIds = (hrRes.data || []).map(c => c.class_id);
  const existingClassIds = new Set(csData.map(c => c.class_id));
  const extraHomeroom = homeroomIds.filter(id => !existingClassIds.has(id)).map(id => ({
    class_subject_id: null, class_id: id, subject_id: null, _homeroom: true
  }));
  const allData = [...csData, ...extraHomeroom];

  list.innerHTML = "";

  if (!allData.length) {
    list.innerHTML = `<div class="text-muted">No classes assigned</div>`;
    return;
  }

  const classIds = [...new Set(allData.map(c => c.class_id))];
  const subjectIds = [...new Set(allData.filter(c => c.subject_id).map(c => c.subject_id))];

  const [classesRes, subjectsRes] = await Promise.all([
    supabaseClient.from("classes").select("class_id, class_name").in("class_id", classIds),
    supabaseClient.from("subjects").select("subject_id, subject_name").in("subject_id", subjectIds)
  ]);

  const classNameMap = {};
  (classesRes.data || []).forEach(cls => { classNameMap[cls.class_id] = cls.class_name; });
  const subjectNameMap = {};
  (subjectsRes.data || []).forEach(sub => { subjectNameMap[sub.subject_id] = sub.subject_name; });

  allData.forEach(c => {
    const btn = document.createElement("button");
    btn.className = "list-group-item list-group-item-action";
    if (c._homeroom) {
      const clsName = classNameMap[c.class_id] || "Unknown Class";
      btn.innerHTML = `<strong>Homeroom</strong><br><small>${clsName}</small>`;
      btn.onclick = () => selectClass({ class_id: c.class_id }, "Homeroom", clsName);
    } else {
      const subjName = subjectNameMap[c.subject_id] || "Unknown Subject";
      const clsName = classNameMap[c.class_id] || "Unknown Class";
      btn.innerHTML = `<strong>${subjName}</strong><br><small>${clsName}</small>`;
      btn.onclick = () => selectClass(c, subjName, clsName);
    }
    list.appendChild(btn);
  });
}

function selectClass(info, subjectName, className) {
  currentClassId = info.class_id;
  currentClassName = className || info.classes?.class_name || "";

  document.getElementById("classHeader").innerHTML = `
    <h4>${subjectName || info.subjects?.subject_name || "Subject"}</h4>
    <p class="text-muted">${currentClassName}</p>
  `;

  resetToOverviewTab();
  loadOverview();
  loadStudents();
}

function resetToOverviewTab() {
  const btn = document.querySelector("#overview-tab");
  if (!btn) return;
  new bootstrap.Tab(btn).show();
}

async function loadOverview() {
  if (!currentClassId) return;

  try {
    const { data: enrollData } = await supabaseClient
      .from("enrollments")
      .select("student_id")
      .eq("class_id", currentClassId)
      .in("status", ["Active", "Approved"]);

    const studentIds = (enrollData || []).map(e => e.student_id);
    const totalStudents = studentIds.length;

    setText("ovStudents", totalStudents);

    if (!totalStudents) {
      setText("ovGrade", "—");
      setText("ovAttendance", "—");
      setText("ovRisk", "0");
      document.getElementById("riskList").innerHTML = `<div class="text-muted">No students in this class.</div>`;
      return;
    }

    const [attRes, gradeRes] = await Promise.all([
      supabaseClient.from("attendance").select("status").in("student_id", studentIds),
      supabaseClient.from("exam_results").select("score").in("student_id", studentIds)
    ]);

    const attData = attRes.data || [];
    const gradeData = gradeRes.data || [];

    const presentCount = attData.filter(r => r.status === "Present" || r.status === "Late").length;
    const attRate = attData.length ? Math.round((presentCount / attData.length) * 100) : null;
    const avgGrade = gradeData.length ? Math.round(gradeData.reduce((s, r) => s + Number(r.score || 0), 0) / gradeData.length) : null;

    setText("ovGrade", avgGrade !== null ? avgGrade + "%" : "—");
    setText("ovAttendance", attRate !== null ? attRate + "%" : "—");

    const riskCount = studentIds.filter(sid => {
      const sAtts = attData.filter(a => a.student_id === sid);
      const sGrades = gradeData.filter(g => g.student_id === sid);
      const sPresent = sAtts.filter(a => a.status === "Present" || a.status === "Late").length;
      const sAttRate = sAtts.length ? (sPresent / sAtts.length) * 100 : 100;
      const sAvg = sGrades.length ? sGrades.reduce((a, b) => a + Number(b.score || 0), 0) / sGrades.length : null;
      return sAttRate < 75 || (sAvg !== null && sAvg < 75);
    }).length;

    setText("ovRisk", riskCount);

    if (riskCount) {
      document.getElementById("riskList").innerHTML = `<div class="text-warning">${riskCount} student(s) need attention (low attendance or failing grades).</div>`;
    } else {
      document.getElementById("riskList").innerHTML = `<div class="text-success">All students are doing well.</div>`;
    }
  } catch (err) {
    console.error("Overview error:", err);
  }
}

async function loadStudents() {
  const tbody = document.getElementById("studentTable");
  if (!tbody) return;

  tbody.innerHTML = '<tr><td colspan="4" class="text-center text-muted py-3">Loading students...</td></tr>';

  try {
    const { data: enrollData } = await supabaseClient
      .from("enrollments")
      .select(`
        student_id,
        students (
          users (full_name)
        )
      `)
      .eq("class_id", currentClassId)
      .in("status", ["Active", "Approved"]);

    if (!enrollData || !enrollData.length) {
      tbody.innerHTML = `<tr><td colspan="4" class="text-center text-muted">No students in this class</td></tr>`;
      return;
    }

    const studentIds = enrollData.map(e => e.student_id);
    const studentNameMap = {};
    enrollData.forEach(e => {
      if (e.students?.users?.full_name) {
        studentNameMap[e.student_id] = e.students.users.full_name;
      }
    });

    const [attRes, gradeRes] = await Promise.all([
      supabaseClient.from("attendance").select("student_id, status").in("student_id", studentIds),
      supabaseClient.from("exam_results").select("student_id, score").in("student_id", studentIds)
    ]);

    const attMap = {};
    (attRes.data || []).forEach(a => {
      if (!attMap[a.student_id]) attMap[a.student_id] = [];
      attMap[a.student_id].push(a.status);
    });

    const gradeMap = {};
    (gradeRes.data || []).forEach(g => {
      if (!gradeMap[g.student_id]) gradeMap[g.student_id] = [];
      gradeMap[g.student_id].push(Number(g.score));
    });

    tbody.innerHTML = studentIds.map(sid => {
      const name = studentNameMap[sid] || "Unknown";
      const attRecords = attMap[sid] || [];
      const grades = gradeMap[sid] || [];

      const presentCount = attRecords.filter(s => s === "Present" || s === "Late").length;
      const attRate = attRecords.length ? Math.round((presentCount / attRecords.length) * 100) : null;
      const avgGrade = grades.length ? Math.round(grades.reduce((a, b) => a + b, 0) / grades.length) : null;

      const isAtRisk = (attRate !== null && attRate < 75) || (avgGrade !== null && avgGrade < 75);
      const statusBadge = isAtRisk ? "danger" : "success";
      const statusText = isAtRisk ? "At Risk" : "Active";

      return `
        <tr>
          <td>${name}</td>
          <td>${avgGrade !== null ? avgGrade + "%" : "—"}</td>
          <td>${attRate !== null ? attRate + "%" : "—"}</td>
          <td><span class="badge bg-${statusBadge}">${statusText}</span></td>
        </tr>
      `;
    }).join("");
  } catch (err) {
    console.error("Load students error:", err);
    tbody.innerHTML = `<tr><td colspan="4" class="text-center text-danger">Error loading students</td></tr>`;
  }
}

// =====================
// PLACEHOLDERS
// =====================
function initTeacherAttendance() {}
function initGradebook() {}


// =====================
// ATTENDANCE PAGE
// =====================
function initTeacherAttendance() {
  loadAttendanceClasses();
  initAttendanceDateTime();

  document.getElementById("saveAttendance")?.addEventListener("click", saveAttendance);
  document.getElementById("resetAttendance")?.addEventListener("click", resetAttendance);
  document.getElementById("attendanceDate")?.addEventListener("change", () => {
    const select = document.getElementById("attendanceClass");
    if (select?.value) loadAttendanceStudents(select.value);
  });
}

// Load teacher classes
async function loadAttendanceClasses() {
  const select = document.getElementById("attendanceClass");
  if (!select) return;

  const [csRes, hrRes] = await Promise.all([
    supabaseClient.from("class_subjects").select(`class_subject_id, classes (class_name), subjects (subject_name)`).in("teacher_id", teacherIds.length ? teacherIds : [0]),
    supabaseClient.from("classes").select("class_id, class_name").in("teacher_id", teacherIds.length ? teacherIds : [0])
  ]);

  select.innerHTML = `<option value="">Select Class</option>`;

  (csRes.data || []).forEach(c => {
    const opt = document.createElement("option");
    opt.value = c.class_subject_id;
    opt.textContent = `${c.subjects.subject_name} – ${c.classes.class_name}`;
    select.appendChild(opt);
  });

  (hrRes.data || []).forEach(c => {
    const opt = document.createElement("option");
    opt.value = `hr_${c.class_id}`;
    opt.textContent = `Homeroom – ${c.class_name}`;
    select.appendChild(opt);
  });

  select.onchange = () => loadAttendanceStudents(select.value);
}

let currentAttendanceClassId = null;
let currentAttendanceSubjectId = null;

// Load students
async function loadAttendanceStudents(classSubjectId) {
  const list = document.getElementById("attendanceList");
  list.innerHTML = "";

  let classId, subjectId;

  if (typeof classSubjectId === "string" && classSubjectId.startsWith("hr_")) {
    classId = parseInt(classSubjectId.replace("hr_", ""), 10);
    subjectId = null;
  } else {
    const { data: cs, error: csError } = await supabaseClient
      .from("class_subjects")
      .select("class_id, subject_id")
      .eq("class_subject_id", classSubjectId)
      .single();

    if (csError || !cs) {
      list.innerHTML = `<div class="text-muted">Invalid class selected</div>`;
      return;
    }

    classId = cs.class_id;
    subjectId = cs.subject_id;
  }

  currentAttendanceClassId = classId;
  currentAttendanceSubjectId = subjectId;
  const attendanceDate = document.getElementById("attendanceDate")?.value || new Date().toISOString().slice(0, 10);

  // ✅ STEP 2: Load students using class_id
  const { data, error } = await supabaseClient
    .from("enrollments")
    .select(`
      student_id,
      students (
        users (full_name)
      )
    `)
    .eq("class_id", classId)
    .in("status", ["Active", "Approved"]);

  if (error || !data || data.length === 0) {
    list.innerHTML = `<div class="text-muted">No students found</div>`;
    document.getElementById("totalStudents").innerText = 0;
    recalcAttendance();
    return;
  }

  document.getElementById("totalStudents").innerText = data.length;

  // ✅ STEP 2b: Fetch existing attendance records for this class + date
  const { data: existingAttendance } = await supabaseClient
    .from("attendance")
    .select("student_id, status")
    .eq("class_id", classId)
    .eq("attendance_date", attendanceDate);

  const attendanceMap = {};
  (existingAttendance || []).forEach(a => {
    attendanceMap[a.student_id] = a.status;
  });

  // ✅ STEP 3: Render students with student_id stored in data attribute
  data.forEach(s => {
    const savedStatus = attendanceMap[s.student_id] || "Present";
    const statuses = ["Present", "Absent", "Late", "Excused"];

    list.innerHTML += `
      <div class="attendance-row" data-student-id="${s.student_id}" data-status="${savedStatus}">
        <div class="student-info">
          <span class="avatar">${s.students.users.full_name.charAt(0)}</span>
          <span>${s.students.users.full_name}</span>
        </div>

        <div class="attendance-actions">
          ${statuses.map(st => `
            <button class="status-btn ${st.toLowerCase()}${st === savedStatus ? " active" : ""}" onclick="setStatus(this,'${st}')">${st.charAt(0)}</button>
          `).join("")}
        </div>
      </div>
    `;
  });

  recalcAttendance();
}

function setStatus(btn, status) {
  const row = btn.closest(".attendance-row");
  row.dataset.status = status;

  row.querySelectorAll(".status-btn").forEach(b => b.classList.remove("active"));
  btn.classList.add("active");

  recalcAttendance();
}

function recalcAttendance() {
  const rows = document.querySelectorAll(".attendance-row");
  let p=0,a=0,l=0,e=0;

  rows.forEach(r => {
    if (r.dataset.status === "Present") p++;
    if (r.dataset.status === "Absent") a++;
    if (r.dataset.status === "Late") l++;
    if (r.dataset.status === "Excused") e++;
  });

  document.getElementById("countPresent").innerText = p;
  document.getElementById("countAbsent").innerText = a;
  document.getElementById("countLate").innerText = l;
  document.getElementById("countExcused").innerText = e;
}

function resetAttendance() {
  document.querySelectorAll(".attendance-row").forEach(r => {
    r.dataset.status = "Present";
    r.querySelectorAll(".status-btn").forEach(b => b.classList.remove("active"));
    r.querySelector(".present").classList.add("active");
  });
  recalcAttendance();
}

async function saveAttendance() {
  const dateInput = document.getElementById("attendanceDate");
  const attendanceDate = dateInput?.value || new Date().toISOString().slice(0, 10);
  const rows = document.querySelectorAll(".attendance-row");

  if (!currentAttendanceClassId) {
    alert("Please select a class first.");
    return;
  }

  if (!rows.length) {
    alert("No students to save.");
    return;
  }

  const records = [];
  rows.forEach(row => {
    const studentId = row.dataset.studentId;
    const status = row.dataset.status;
    if (studentId && status) {
      records.push({
        student_id: Number(studentId),
        class_id: currentAttendanceClassId,
        subject_id: currentAttendanceSubjectId,
        attendance_date: attendanceDate,
        status: status,
        recorded_by: user.user_id || null,
        created_at: new Date().toISOString()
      });
    }
  });

  if (!records.length) {
    alert("No valid attendance records to save.");
    return;
  }

  try {
    const { error: delError } = await supabaseClient
      .from("attendance")
      .delete()
      .eq("class_id", currentAttendanceClassId)
      .eq("attendance_date", attendanceDate);

    if (delError) {
      alert("Failed to update: " + delError.message);
      return;
    }

    const { error } = await supabaseClient.from("attendance").insert(records);

    if (error) {
      alert("Failed to save: " + error.message);
      return;
    }

    alert(`Attendance saved for ${records.length} students on ${attendanceDate} ✅`);
  } catch (err) {
    alert("Error saving attendance: " + err.message);
  }
}
function initAttendanceDateTime() {
  const dateInput = document.getElementById("attendanceDate");
  if (!dateInput) return;

  const today = new Date();
  const yyyy = today.getFullYear();
  const mm = String(today.getMonth() + 1).padStart(2, "0");
  const dd = String(today.getDate()).padStart(2, "0");
  dateInput.value = `${yyyy}-${mm}-${dd}`;
}

function updateAttendanceTime() {
  const timeDisplay = document.getElementById("attendanceTime");
  if (!timeDisplay) return;

  const now = new Date();
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");

  timeDisplay.innerText = `${hh}:${mm}`;
}

// =====================
// GRADEBOOK PAGE
// =====================
let currentGradebookClassSubjectId = null;
let currentGradebookMidtermId = null;
let currentGradebookFinalId = null;

function initGradebook() {
  loadGradebookClasses();

  document.getElementById("gradebookClass")?.addEventListener("change", e => {
    currentGradebookClassSubjectId = e.target.value;
    if (e.target.value) {
      loadGradebookStudents(e.target.value);
    } else {
      document.getElementById("gradebookBody").innerHTML =
        `<tr><td colspan="5" class="text-muted text-center">Select a class to load students</td></tr>`;
      document.getElementById("examInfo").textContent = "";
    }
  });

  document.getElementById("saveGradebookBtn")?.addEventListener("click", saveGradebook);
  document.getElementById("studentSearch")?.addEventListener("input", filterGradebook);
}

async function loadGradebookClasses() {
  const select = document.getElementById("gradebookClass");
  if (!select) return;

  const [csRes, hrRes] = await Promise.all([
    supabaseClient.from("class_subjects").select(`class_subject_id, classes (class_name), subjects (subject_name)`).in("teacher_id", teacherIds.length ? teacherIds : [0]),
    supabaseClient.from("classes").select("class_id, class_name").in("teacher_id", teacherIds.length ? teacherIds : [0])
  ]);

  select.innerHTML = `<option value="">Select Class</option>`;

  (csRes.data || []).forEach(c => {
    const opt = document.createElement("option");
    opt.value = c.class_subject_id;
    opt.textContent = `${c.subjects.subject_name} – ${c.classes.class_name}`;
    select.appendChild(opt);
  });

  (hrRes.data || []).forEach(c => {
    const opt = document.createElement("option");
    opt.value = `hr_${c.class_id}`;
    opt.textContent = `Homeroom – ${c.class_name}`;
    select.appendChild(opt);
  });
}

function getLetterGrade(score, gradingRules) {
  if (score === null || score === undefined || score === "") return "—";
  for (const g of gradingRules) {
    if (score >= g.min_score && score <= g.max_score) return g.grade;
  }
  return "—";
}

async function loadGradebookStudents(classSubjectId) {
  const tbody = document.getElementById("gradebookBody");
  const examInfo = document.getElementById("examInfo");
  tbody.innerHTML = `<tr><td colspan="5" class="text-center text-muted py-3">Loading...</td></tr>`;
  examInfo.textContent = "";

  let classId, subjectId;

  if (typeof classSubjectId === "string" && classSubjectId.startsWith("hr_")) {
    classId = parseInt(classSubjectId.replace("hr_", ""), 10);
    subjectId = null;
  } else {
    const { data: cs } = await supabaseClient
      .from("class_subjects")
      .select("class_id, subject_id")
      .eq("class_subject_id", classSubjectId)
      .single();

    if (!cs) {
      tbody.innerHTML = `<tr><td colspan="5">Invalid class</td></tr>`;
      return;
    }
    classId = cs.class_id;
    subjectId = cs.subject_id;
  }

  const { data: enrollData } = await supabaseClient
    .from("enrollments")
    .select(`
      student_id,
      students (
        users (full_name)
      )
    `)
    .eq("class_id", classId)
    .in("status", ["Active", "Approved"]);

  if (!enrollData || !enrollData.length) {
    tbody.innerHTML = `<tr><td colspan="5">No students</td></tr>`;
    return;
  }

  // Find midterm and final exams for this class
  let examsQuery = supabaseClient.from("exams").select("exam_id, exam_name").eq("class_id", classId).order("exam_id", { ascending: true });
  if (subjectId) examsQuery = examsQuery.eq("subject_id", subjectId);
  const { data: exams } = await examsQuery;

  let midtermExam = null;
  let finalExam = null;

  if (exams && exams.length > 0) {
    // Try to match by name
    for (const ex of exams) {
      const name = ex.exam_name.toLowerCase();
      if (name.includes("midterm") || name.includes("mid-term") || name.includes("mid term")) {
        midtermExam = ex;
      }
      if (name.includes("final")) {
        finalExam = ex;
      }
    }
    // Fallback: use first exam as midterm, second as final
    if (!midtermExam && exams.length >= 1) midtermExam = exams[0];
    if (!finalExam && exams.length >= 2) finalExam = exams[1];
  }

  currentGradebookMidtermId = midtermExam?.exam_id || null;
  currentGradebookFinalId = finalExam?.exam_id || null;

  if (midtermExam || finalExam) {
    examInfo.textContent = `Exams: ${midtermExam ? "Midterm → " + midtermExam.exam_name : "No midterm exam"}${finalExam ? " | Final → " + finalExam.exam_name : " — No final exam"}`;
    examInfo.innerHTML += ` <button class="btn btn-sm btn-link p-0" onclick="document.getElementById('gradebookClass').dispatchEvent(new Event('change'))">Refresh</button>`;
  } else {
    examInfo.textContent = "No exams found for this class. Create exams in Exam Schedule first.";
  }

  const studentIds = enrollData.map(e => e.student_id);

  // Load existing results for both exams
  const [midtermRes, finalRes, gradingRes] = await Promise.all([
    currentGradebookMidtermId
      ? supabaseClient.from("exam_results").select("student_id, score").eq("exam_id", currentGradebookMidtermId).in("student_id", studentIds)
      : { data: [] },
    currentGradebookFinalId
      ? supabaseClient.from("exam_results").select("student_id, score").eq("exam_id", currentGradebookFinalId).in("student_id", studentIds)
      : { data: [] },
    supabaseClient.from("grading_system").select("grade, min_score, max_score").order("min_score", { ascending: false })
  ]);

  const midtermMap = {};
  (midtermRes.data || []).forEach(r => { midtermMap[r.student_id] = r.score; });

  const finalMap = {};
  (finalRes.data || []).forEach(r => { finalMap[r.student_id] = r.score; });

  const gradingRules = gradingRes.data || [];

  tbody.innerHTML = enrollData.map(e => {
    const midScore = midtermMap[e.student_id] !== undefined ? midtermMap[e.student_id] : "";
    const finScore = finalMap[e.student_id] !== undefined ? finalMap[e.student_id] : "";
    const mid = Number(midScore) || 0;
    const fin = Number(finScore) || 0;
    const finalGrade = (mid || fin) ? Math.round((mid * 0.5) + (fin * 0.5)) : null;
    const letter = finalGrade !== null ? getLetterGrade(finalGrade, gradingRules) : "—";

    return `
      <tr>
        <td class="student-name">${e.students.users.full_name}</td>
        <td class="text-center">
          <input type="number" min="0" max="100"
            class="form-control form-control-sm text-center grade-midterm"
            value="${midScore}" data-student-id="${e.student_id}">
        </td>
        <td class="text-center">
          <input type="number" min="0" max="100"
            class="form-control form-control-sm text-center grade-final"
            value="${finScore}" data-student-id="${e.student_id}">
        </td>
        <td class="text-center final-grade">${finalGrade !== null ? finalGrade + "%" : "—"}</td>
        <td class="text-center"><span class="badge bg-dark">${letter}</span></td>
      </tr>
    `;
  }).join("");

  // Auto-calculate on input change
  document.querySelectorAll(".grade-midterm, .grade-final").forEach(input => {
    input.addEventListener("input", updateGradebookRow);
  });
}

function updateGradebookRow() {
  const gradingCache = window._gradingCache || [];

  document.querySelectorAll("#gradebookBody tr").forEach(row => {
    const midInput = row.querySelector(".grade-midterm");
    const finInput = row.querySelector(".grade-final");
    const finalEl = row.querySelector(".final-grade");
    const letterEl = row.querySelector(".badge");
    if (!midInput || !finInput) return;

    const mid = Number(midInput.value) || 0;
    const fin = Number(finInput.value) || 0;
    const hasScore = midInput.value !== "" || finInput.value !== "";

    if (hasScore) {
      const finalGrade = Math.round((mid * 0.5) + (fin * 0.5));
      finalEl.textContent = finalGrade + "%";
      const letter = getLetterGrade(finalGrade, gradingCache);
      if (letterEl) letterEl.textContent = letter;
    } else {
      finalEl.textContent = "—";
      if (letterEl) letterEl.textContent = "—";
    }
  });
}

async function saveGradebook() {
  if (!currentGradebookClassSubjectId) {
    alert("Please select a class first.");
    return;
  }

  const { data: cs } = await supabaseClient
    .from("class_subjects")
    .select("class_id, subject_id")
    .eq("class_subject_id", currentGradebookClassSubjectId)
    .single();

  const rows = document.querySelectorAll("#gradebookBody tr");
  let hasMidterm = false, hasFinal = false;

  rows.forEach(row => {
    const midInput = row.querySelector(".grade-midterm");
    const finInput = row.querySelector(".grade-final");
    if (midInput?.value?.trim()) hasMidterm = true;
    if (finInput?.value?.trim()) hasFinal = true;
  });

  if (!hasMidterm && !hasFinal) {
    alert("No grades to save. Enter scores first.");
    return;
  }

  try {
    // Auto-create midterm exam if needed
    if (hasMidterm && !currentGradebookMidtermId) {
      const { data: newExam } = await supabaseClient.from("exams").insert([{
        exam_name: "Midterm Exam",
        subject_id: cs.subject_id,
        class_id: cs.class_id,
        start_date: new Date().toISOString().slice(0, 10),
        max_marks: 100,
        status: "Scheduled"
      }]).select("exam_id").single();
      currentGradebookMidtermId = newExam.exam_id;
    }

    // Auto-create final exam if needed
    if (hasFinal && !currentGradebookFinalId) {
      const { data: newExam } = await supabaseClient.from("exams").insert([{
        exam_name: "Final Exam",
        subject_id: cs.subject_id,
        class_id: cs.class_id,
        start_date: new Date().toISOString().slice(0, 10),
        max_marks: 100,
        status: "Scheduled"
      }]).select("exam_id").single();
      currentGradebookFinalId = newExam.exam_id;
    }

    // Build records
    const midtermRecords = [];
    const finalRecords = [];

    rows.forEach(row => {
      const midInput = row.querySelector(".grade-midterm");
      const finInput = row.querySelector(".grade-final");
      if (!midInput || !finInput) return;

      const studentId = midInput.dataset.studentId;
      if (!studentId) return;

      const midScore = midInput.value.trim();
      const finScore = finInput.value.trim();

      if (currentGradebookMidtermId && midScore !== "") {
        midtermRecords.push({
          student_id: Number(studentId),
          exam_id: currentGradebookMidtermId,
          subject_id: cs.subject_id,
          score: Number(midScore)
        });
      }

      if (currentGradebookFinalId && finScore !== "") {
        finalRecords.push({
          student_id: Number(studentId),
          exam_id: currentGradebookFinalId,
          subject_id: cs.subject_id,
          score: Number(finScore)
        });
      }
    });

    // Save midterm
    if (midtermRecords.length) {
      await supabaseClient.from("exam_results").delete().eq("exam_id", currentGradebookMidtermId);
      const { error } = await supabaseClient.from("exam_results").insert(midtermRecords);
      if (error) { alert("Midterm save failed: " + error.message); return; }
    }

    // Save final
    if (finalRecords.length) {
      await supabaseClient.from("exam_results").delete().eq("exam_id", currentGradebookFinalId);
      const { error } = await supabaseClient.from("exam_results").insert(finalRecords);
      if (error) { alert("Final save failed: " + error.message); return; }
    }

    alert(`Grades saved! ${midtermRecords.length} midterm + ${finalRecords.length} final ✅`);

    // Refresh to show updated exam info
    loadGradebookStudents(currentGradebookClassSubjectId);
  } catch (err) {
    alert("Error saving grades: " + err.message);
  }
}

function filterGradebook(e) {
  const keyword = e.target.value.toLowerCase();
  document.querySelectorAll("#gradebookBody tr").forEach(row => {
    const name = row.querySelector(".student-name")?.innerText.toLowerCase();
    row.style.display = name?.includes(keyword) ? "" : "none";
  });
}

// =====================
// EXAM SCHEDULE PAGE
// =====================
let examScheduleFilter = "All";
let editingExamId = null;

function initExamSchedule() {
  renderCalendar();
  loadExams();

  document.querySelectorAll(".filter-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".filter-btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      examScheduleFilter = btn.textContent.trim();
      loadExams();
    });
  });

  document.getElementById("openCreateExamBtn")?.addEventListener("click", () => openExamModal());
  document.getElementById("saveExamBtn")?.addEventListener("click", saveExam);
}

// =====================
// CALENDAR
// =====================
function renderCalendar() {
  const calendarDates = document.getElementById("calendarDates");
  if (!calendarDates) return;

  const today = new Date();
  const year = today.getFullYear();
  const month = today.getMonth();

  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  document.getElementById("calendarMonth").innerText =
    today.toLocaleDateString(undefined, { month: "long", year: "numeric" });

  calendarDates.innerHTML = "";

  for (let i = 0; i < firstDay; i++) {
    calendarDates.innerHTML += `<div class="calendar-cell empty"></div>`;
  }

  for (let d = 1; d <= daysInMonth; d++) {
    const isToday = d === today.getDate();
    calendarDates.innerHTML += `
      <div class="calendar-cell ${isToday ? "today" : ""}" data-day="${d}">
        ${d}
      </div>
    `;
  }
}

function getExamDateStatus(startDate) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const examDate = new Date(startDate);
  examDate.setHours(0, 0, 0, 0);

  if (examDate.getTime() === today.getTime()) return "Today";
  if (examDate > today) return "Upcoming";
  return "Completed";
}

async function openExamModal(examData) {
  const titleEl = document.getElementById("examModalTitle");
  const saveBtn = document.getElementById("saveExamBtn");
  const editId = document.getElementById("editExamId");
  const subjectSelect = document.getElementById("examSubjectSelect");
  const classSelect = document.getElementById("examClassSelect");

  const [csDataRes, hrRes] = await Promise.all([
    supabaseClient.from("class_subjects").select(`class_id, subject_id, classes ( class_name ), subjects ( subject_name )`).in("teacher_id", teacherIds.length ? teacherIds : [0]),
    supabaseClient.from("classes").select("class_id, class_name").in("teacher_id", teacherIds.length ? teacherIds : [0])
  ]);

  const csData = csDataRes.data || [];

  const seenSubjects = {}, seenClasses = {};
  subjectSelect.innerHTML = `<option value="">Select subject</option>`;
  classSelect.innerHTML = `<option value="">Select class</option>`;

  (csData || []).forEach(c => {
    if (c.subject_id && !seenSubjects[c.subject_id]) {
      seenSubjects[c.subject_id] = true;
      subjectSelect.innerHTML += `<option value="${c.subject_id}">${c.subjects?.subject_name || "Subject"}</option>`;
    }
    if (c.class_id && !seenClasses[c.class_id]) {
      seenClasses[c.class_id] = true;
      classSelect.innerHTML += `<option value="${c.class_id}">${c.classes?.class_name || "Class"}</option>`;
    }
  });

  (hrRes.data || []).forEach(c => {
    if (!seenClasses[c.class_id]) {
      seenClasses[c.class_id] = true;
      classSelect.innerHTML += `<option value="${c.class_id}">${c.class_name} (Homeroom)</option>`;
    }
  });

  if (examData) {
    editingExamId = examData.exam_id;
    titleEl.textContent = "Edit Exam";
    saveBtn.textContent = "Update Exam";
    editId.value = examData.exam_id;
    document.getElementById("examTitleInput").value = examData.exam_name || "";
    subjectSelect.value = examData.subject_id || "";
    classSelect.value = examData.class_id || "";
    document.getElementById("examDateInput").value = examData.start_date ? examData.start_date.split("T")[0] : "";
    document.getElementById("examMaxMarksInput").value = examData.max_marks || 100;
    document.getElementById("examStatusSelect").value = examData.status || "Draft";
  } else {
    editingExamId = null;
    titleEl.textContent = "Schedule Exam";
    saveBtn.textContent = "Create Exam";
    editId.value = "";
    document.getElementById("examForm").reset();
    document.getElementById("examDateInput").value = new Date().toISOString().slice(0, 10);
    document.getElementById("examMaxMarksInput").value = 100;
    document.getElementById("examStatusSelect").value = "Draft";
  }

  const modal = new bootstrap.Modal(document.getElementById("examModal"));
  modal.show();
}

async function saveExam() {
  const examName = document.getElementById("examTitleInput").value.trim();
  const subjectId = document.getElementById("examSubjectSelect").value;
  const classId = document.getElementById("examClassSelect").value;
  const examDate = document.getElementById("examDateInput").value;
  const maxMarks = Number(document.getElementById("examMaxMarksInput").value);
  const status = document.getElementById("examStatusSelect").value;

  if (!examName || !subjectId || !classId || !examDate) {
    alert("Please fill all required fields.");
    return;
  }

  const payload = {
    exam_name: examName,
    subject_id: Number(subjectId),
    class_id: Number(classId),
    start_date: examDate,
    max_marks: maxMarks || 100,
    status
  };

  try {
    let error;
    if (editingExamId) {
      ({ error } = await supabaseClient.from("exams").update(payload).eq("exam_id", editingExamId));
    } else {
      ({ error } = await supabaseClient.from("exams").insert([payload]));
    }

    if (error) {
      alert("Failed to save: " + error.message);
      return;
    }

    bootstrap.Modal.getInstance(document.getElementById("examModal"))?.hide();
    editingExamId = null;
    loadExams();
  } catch (err) {
    alert("Error saving exam: " + err.message);
  }
}

async function deleteExam(examId) {
  if (!confirm("Delete this exam? This cannot be undone.")) return;

  try {
    await supabaseClient.from("exam_results").delete().eq("exam_id", examId);
    const { error } = await supabaseClient.from("exams").delete().eq("exam_id", examId);
    if (error) {
      alert("Failed to delete: " + error.message);
      return;
    }
    loadExams();
  } catch (err) {
    alert("Error deleting exam: " + err.message);
  }
}

async function loadExams() {
  const list = document.getElementById("examList");
  if (!list) return;

  list.innerHTML = `<div class="text-muted text-center py-4">Loading exams...</div>`;

  try {
    const classIds = await getTeacherClassIds();
    if (!classIds.length) {
      list.innerHTML = `<div class="text-muted text-center py-4">No classes assigned to you.</div>`;
      return;
    }

    const { data: exams } = await supabaseClient
      .from("exams")
      .select(`
        exam_id, exam_name, start_date, max_marks, status,
        subject_id,
        class_id,
        subjects ( subject_name ),
        classes ( class_name )
      `)
      .in("class_id", classIds)
      .order("start_date", { ascending: true });

    if (!exams || !exams.length) {
      list.innerHTML = `<div class="text-muted text-center py-4">No exams scheduled for your classes.</div>`;
      return;
    }

    const studentCounts = {};
    for (const classId of [...new Set(exams.map(e => e.class_id))]) {
      const { count } = await supabaseClient
        .from("enrollments")
        .select("student_id", { count: "exact", head: true })
        .eq("class_id", classId)
        .in("status", ["Active", "Approved"]);
      studentCounts[classId] = count || 0;
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const enriched = exams.map(e => {
      const dateStatus = getExamDateStatus(e.start_date);
      const badgeStatus = dateStatus === "Today" ? "Today"
        : e.status === "Completed" ? "Completed"
        : dateStatus === "Upcoming" ? "Upcoming"
        : e.status || "Draft";
      return { ...e, dateStatus, badgeStatus };
    });

    const filtered = examScheduleFilter === "All"
      ? enriched
      : enriched.filter(e => e.badgeStatus === examScheduleFilter);

    if (!filtered.length) {
      list.innerHTML = `<div class="text-muted text-center py-4">No ${examScheduleFilter.toLowerCase()} exams.</div>`;
      return;
    }

    const examDates = enriched.map(e => {
      if (!e.start_date) return null;
      const d = new Date(e.start_date);
      return d.getDate();
    }).filter(Boolean);

    document.querySelectorAll(".calendar-cell[data-day]").forEach(cell => {
      const day = Number(cell.dataset.day);
      if (examDates.includes(day)) {
        cell.style.textDecoration = "underline";
        cell.style.fontWeight = "600";
      }
    });

    list.innerHTML = filtered.map(e => {
      const badge = getExamBadge(e.badgeStatus);
      const examDate = e.start_date ? new Date(e.start_date).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" }) : "TBD";

      return `
        <div class="exam-card">
          <div class="exam-header">
            <strong>${e.exam_name}</strong>
            <div class="d-flex gap-2 align-items-center">
              ${badge}
              <button class="btn btn-sm btn-outline-primary" onclick="editExam(${e.exam_id})" title="Edit"><i class="bi bi-pencil"></i></button>
              <button class="btn btn-sm btn-outline-danger" onclick="deleteExam(${e.exam_id})" title="Delete"><i class="bi bi-trash"></i></button>
            </div>
          </div>

          <div class="text-muted mb-2">
            ${e.subjects?.subject_name || "Unknown"} · ${e.classes?.class_name || "Unknown"}
          </div>

          <div class="exam-meta">
            <span><i class="bi bi-calendar3"></i> ${examDate}</span>
            <span><i class="bi bi-trophy"></i> ${e.max_marks || 100} marks</span>
            <span><i class="bi bi-people"></i> ${studentCounts[e.class_id] || 0} students</span>
          </div>
        </div>
      `;
    }).join("");
  } catch (err) {
    console.error("Load exams error:", err);
    list.innerHTML = `<div class="text-danger text-center py-4">Error loading exams.</div>`;
  }
}

async function editExam(examId) {
  const { data: exam } = await supabaseClient
    .from("exams")
    .select("*")
    .eq("exam_id", examId)
    .single();

  if (exam) openExamModal(exam);
}

function getExamBadge(status) {
  switch (status) {
    case "Today":
      return `<span class="badge bg-danger-subtle text-danger">Today</span>`;
    case "Upcoming":
      return `<span class="badge bg-primary-subtle text-primary">Upcoming</span>`;
    case "Completed":
      return `<span class="badge bg-success-subtle text-success">Completed</span>`;
    case "Draft":
      return `<span class="badge bg-secondary-subtle text-secondary">Draft</span>`;
    default:
      return "";
  }
}