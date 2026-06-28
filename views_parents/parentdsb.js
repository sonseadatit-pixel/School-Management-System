// parent auth start
//=========//
// do not delete this the  //

const role = (sessionStorage.getItem("userRole") || "").toLowerCase();

console.log("Current Role:", role);

if (!role || role !== "parent") {
    alert("Access Denied!");

    // Redirect back to login page
    window.location.href = "../login/login.html";
}

// do not delete this the  //
//=========//

// Use variables from ../login/supabase.js (SUPABASE_URL, SUPABASE_ANON_KEY, window.supabaseClient)
const headers = {
    apikey: SUPABASE_ANON_KEY,
    Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
    "Content-Type": "application/json"
};

// parent auth finish

// parent page router start
// ====== PAGE DETECTION ====== //
// Detect which page is loaded and run appropriate logic

document.addEventListener("DOMContentLoaded", async () => {
    try {
        // Detect page by checking for unique elements
        if (document.getElementById("feePageContainer")) {
            await loadFeePaymentsPage();
        } else if (document.getElementById("reportCardPageContainer")) {
            await loadReportCardPage();
        } else if (document.getElementById("attendancePageContainer")) {
            await loadAttendancePage();
        } else if (document.getElementById("childrenListContainer")) {
            await loadChildrenListPage();
        } else if (document.getElementById("childrenContainer")) {
            await loadParentDashboard();
        }
    } catch (error) {
        console.error("Page Load Error:", error);
    }
});

// parent page router finish

// parent dashboard start
// ============================================================ //
// ====== PARENT DASHBOARD (index.html) LOGIC ====== //
// ============================================================ //

async function loadParentDashboard() {
    try {
        const userId = sessionStorage.getItem("userId");
        const userFullName = sessionStorage.getItem("userFullName") || "Parent";

        if (!userId) {
            console.error("No userId found in localStorage");
            showEmptyState("Please log in to view your dashboard.");
            return;
        }

        setGreeting(userFullName);

        const parent = await fetchParentByUserId(userId);
        if (!parent) {
            console.error("No parent record found for userId:", userId);
            showEmptyState("No parent profile found for your account.");
            return;
        }

        const children = await fetchChildrenByParentId(parent.parent_id);
        if (!children || children.length === 0) {
            showEmptyState("No children linked to your account yet.");
            updateStatsCards(0, 0, 0, 0);
            return;
        }

        const childrenData = [];
        for (const child of children) {
            const studentData = await buildChildData(child);
            childrenData.push(studentData);
        }

        const totalChildren = childrenData.length;
        const overallAttendance = calculateOverallAttendance(childrenData);
        const avgGrade = calculateAvgGradeScore(childrenData);
        const feesDue = countFeesDue(childrenData);

        updateStatsCards(totalChildren, overallAttendance, avgGrade, feesDue);
        renderChildrenCards(childrenData);
    } catch (error) {
        console.error("Dashboard Error:", error);
        showEmptyState("An error occurred while loading the dashboard.");
    }
}

// ====== GREETING ====== //

function setGreeting(fullName) {
    const hour = new Date().getHours();
    let greeting = "Good morning";
    if (hour >= 12 && hour < 17) greeting = "Good afternoon";
    else if (hour >= 17) greeting = "Good evening";

    const now = new Date();
    const monthName = now.toLocaleString("en-US", { month: "long", year: "numeric" });

    const greetEl = document.getElementById("greetingText");
    const subEl = document.getElementById("greetingSubtext");
    if (greetEl) greetEl.textContent = `${greeting}, ${fullName} 👋`;
    if (subEl) subEl.textContent = `Here's an overview of your children's progress for ${monthName}.`;
}

// ====== DASHBOARD UI ====== //

function updateStatsCards(total, attendance, avgGrade, feesDue) {
    const el1 = document.getElementById("totalChildren");
    const el2 = document.getElementById("overallAttendance");
    const el3 = document.getElementById("avgGradeScore");
    const el4 = document.getElementById("feesDueCount");
    if (el1) el1.textContent = total;
    if (el2) el2.textContent = `${attendance}%`;
    if (el3) el3.textContent = `${avgGrade}%`;
    if (el4) el4.textContent = feesDue > 0 ? `${feesDue} child` : "0";
}

function renderChildrenCards(childrenData) {
    const container = document.getElementById("childrenContainer");
    const loading = document.getElementById("loadingState");

    if (loading) loading.remove();

    if (childrenData.length === 0) {
        const empty = document.getElementById("emptyState");
        if (empty) empty.classList.remove("d-none");
        return;
    }

    childrenData.forEach(child => {
        const cardHTML = createChildCard(child);
        container.insertAdjacentHTML("beforeend", cardHTML);
    });
}

function createChildCard(child) {
    const initials = getInitials(child.studentName);
    const avatarColor = getAvatarColor(child.studentName);
    const feesBadge = child.feeStatus.hasDue
        ? `<span class="badge bg-danger-subtle text-danger rounded-pill px-3 py-2"><i class="bi bi-currency-dollar"></i> Fee Due</span>`
        : `<span class="badge bg-success-subtle text-success rounded-pill px-3 py-2"><i class="bi bi-currency-dollar"></i> Fees Paid</span>`;

    const attendanceHTML = renderAttendanceList(child.recentAttendance);
    const gradesHTML = renderGradesList(child.grades);

    return `
    <div class="child-card card border-0 shadow-sm mb-4">
        <div class="card-body p-4">
            <div class="d-flex justify-content-between align-items-center mb-3">
                <div class="d-flex align-items-center gap-3">
                    <div class="child-avatar rounded-circle d-flex align-items-center justify-content-center text-white fw-bold" style="background-color: ${avatarColor}; width: 45px; height: 45px;">
                        ${initials}
                    </div>
                    <div>
                        <h6 class="mb-0 fw-bold">${child.studentName}</h6>
                        <small class="text-muted">${child.className}${child.sectionName ? ' – Section ' + child.sectionName : ''}</small>
                    </div>
                </div>
                ${feesBadge}
            </div>
            <div class="row g-3">
                <div class="col-md-6">
                    <div class="attendance-box bg-light rounded-3 p-3 h-100">
                        <div class="d-flex justify-content-between align-items-center mb-3">
                            <span class="fw-semibold small">Recent Attendance</span>
                            <span class="text-primary fw-bold small">${child.attendanceRate}% this month</span>
                        </div>
                        ${attendanceHTML}
                    </div>
                </div>
                <div class="col-md-6">
                    <div class="grades-box bg-light rounded-3 p-3 h-100">
                        <div class="d-flex justify-content-between align-items-center mb-3">
                            <span class="fw-semibold small">Latest Grades</span>
                            <span class="text-muted small">${child.grades.length > 0 ? child.grades[0].examName : ''}</span>
                        </div>
                        ${gradesHTML}
                    </div>
                </div>
            </div>
        </div>
    </div>`;
}

function renderAttendanceList(attendanceRecords) {
    if (!attendanceRecords || attendanceRecords.length === 0) {
        return `<p class="text-muted small mb-0">No attendance records found.</p>`;
    }
    let html = "";
    attendanceRecords.forEach(record => {
        const date = new Date(record.attendance_date);
        const dayName = date.toLocaleDateString("en-US", { weekday: "short" });
        const monthDay = date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
        const displayDate = `${dayName} ${monthDay}`;
        let statusDot = "", statusText = "";
        switch (record.status) {
            case "Present":
                statusDot = `<span class="status-dot bg-success"></span>`;
                statusText = `<span class="text-success small">Present</span>`;
                break;
            case "Absent":
                statusDot = `<span class="status-dot bg-danger"></span>`;
                statusText = `<span class="text-danger small">Absent</span>`;
                break;
            case "Late":
                statusDot = `<span class="status-dot bg-warning"></span>`;
                statusText = `<span class="text-warning small">Late</span>`;
                break;
            case "Permission":
                statusDot = `<span class="status-dot bg-info"></span>`;
                statusText = `<span class="text-info small">Permission</span>`;
                break;
            default:
                statusDot = `<span class="status-dot bg-secondary"></span>`;
                statusText = `<span class="text-secondary small">${record.status}</span>`;
        }
        html += `
        <div class="d-flex justify-content-between align-items-center mb-2">
            <span class="small text-muted">${displayDate}</span>
            <div class="d-flex align-items-center gap-2">${statusDot} ${statusText}</div>
        </div>`;
    });
    return html;
}

function renderGradesList(grades) {
    if (!grades || grades.length === 0) {
        return `<p class="text-muted small mb-0">No grade records found.</p>`;
    }
    let html = "";
    grades.forEach(grade => {
        const percentage = Math.min(Math.round(grade.score), 100);
        const barColor = getGradeColor(percentage);
        html += `
        <div class="grade-item mb-3">
            <div class="d-flex justify-content-between align-items-center mb-1">
                <div class="d-flex align-items-center gap-2">
                    <span class="grade-letter fw-bold small">${grade.grade}</span>
                    <span class="small">${grade.subjectName}</span>
                </div>
                <span class="small text-muted">${percentage}%</span>
            </div>
            <div class="progress" style="height: 6px;">
                <div class="progress-bar ${barColor}" role="progressbar" style="width: ${percentage}%" aria-valuenow="${percentage}" aria-valuemin="0" aria-valuemax="100"></div>
            </div>
        </div>`;
    });
    return html;
}

function showEmptyState(message) {
    const loading = document.getElementById("loadingState");
    if (loading) loading.remove();
    const emptyState = document.getElementById("emptyState");
    if (emptyState) {
        emptyState.classList.remove("d-none");
        const p = emptyState.querySelector("p");
        if (p) p.textContent = message;
    }
}

// parent dashboard finish

// parent children list start
// ============================================================ //
// ====== CHILDREN LIST PAGE (children_list.html) LOGIC ====== //
// ============================================================ //

async function loadChildrenListPage() {
    try {
        const userId = sessionStorage.getItem("userId");

        if (!userId) {
            console.error("No userId found in localStorage");
            showChildrenListEmpty("Please log in to view your children.");
            return;
        }

        const parent = await fetchParentByUserId(userId);
        if (!parent) {
            showChildrenListEmpty("No parent profile found for your account.");
            return;
        }

        const children = await fetchChildrenForList(parent.parent_id);
        if (!children || children.length === 0) {
            showChildrenListEmpty("No children linked to your account yet.");
            return;
        }

        // Build detailed data for each child
        const childrenProfiles = [];
        for (const child of children) {
            const profile = await buildChildProfile(child);
            childrenProfiles.push(profile);
        }

        renderChildrenListCards(childrenProfiles);

        // Setup search functionality
        const searchInput = document.getElementById("childrenSearchInput");
        if (searchInput) {
            searchInput.addEventListener("input", (e) => {
                filterChildrenList(e.target.value, childrenProfiles);
            });
        }
    } catch (error) {
        console.error("Children List Error:", error);
        showChildrenListEmpty("An error occurred while loading children data.");
    }
}

async function fetchChildrenForList(parentId) {
    try {
        const response = await fetch(
            `${SUPABASE_URL}/rest/v1/student_parents?parent_id=eq.${parentId}&select=student_id,students(student_id,user_id,student_code,date_of_birth,enrollment_date,current_address,status,users(full_name,gender,phone,email))`,
            { headers }
        );
        const data = await response.json();
        return data || [];
    } catch (error) {
        console.error("Error fetching children for list:", error);
        return [];
    }
}

async function buildChildProfile(childLink) {
    const student = childLink.students;
    const studentId = student.student_id;
    const user = student.users || {};

    // Get enrollment info (class, section)
    const enrollment = await fetchEnrollment(studentId);

    // Get class teacher
    const classTeacher = await fetchClassTeacher(enrollment);

    // Get attendance rate (all time)
    const attendanceRate = await calculateTotalAttendanceRate(studentId);

    // Get GPA from exam results
    const gpaData = await calculateGPA(studentId);
    const gpa = gpaData.gpa;
    const avgScore = gpaData.avgScore;
    const gradeLetter = avgScore ? scoreToGrade(avgScore) : "N/A";

    return {
        studentId,
        studentName: user.full_name || "Unknown",
        studentCode: student.student_code || "N/A",
        dateOfBirth: student.date_of_birth,
        enrollmentDate: student.enrollment_date,
        currentAddress: student.current_address || "N/A",
        status: student.status || "Active",
        gender: user.gender || "",
        phone: user.phone || "N/A",
        email: user.email || "N/A",
        className: enrollment ? enrollment.className : "N/A",
        sectionName: enrollment ? enrollment.sectionName : "",
        classTeacher: classTeacher || "N/A",
        attendanceRate,
        gpa,
        avgScore,
        gradeLetter
    };
}

async function fetchClassTeacher(enrollment) {
    if (!enrollment || !enrollment.classId) return "N/A";
    try {
        // First try: class_subjects table
        const response = await fetch(
            `${SUPABASE_URL}/rest/v1/class_subjects?class_id=eq.${enrollment.classId}&select=teacher_id,teachers(user_id,users(full_name))&limit=1`,
            { headers }
        );
        const data = await response.json();
        if (data && data.length > 0 && data[0].teachers && data[0].teachers.users) {
            return data[0].teachers.users.full_name;
        }

        // Second try: classes.teacher_id directly
        const classResp = await fetch(
            `${SUPABASE_URL}/rest/v1/classes?class_id=eq.${enrollment.classId}&select=teacher_id,teachers(user_id,users(full_name))`,
            { headers }
        );
        const classData = await classResp.json();
        if (classData && classData.length > 0 && classData[0].teachers && classData[0].teachers.users) {
            return classData[0].teachers.users.full_name;
        }

        return "N/A";
    } catch (error) {
        console.error("Error fetching class teacher:", error);
        return "N/A";
    }
}

async function calculateTotalAttendanceRate(studentId) {
    try {
        const response = await fetch(
            `${SUPABASE_URL}/rest/v1/attendance?student_id=eq.${studentId}&select=status`,
            { headers }
        );
        const data = await response.json();
        if (!data || data.length === 0) return 0;
        const presentCount = data.filter(a => a.status === "Present" || a.status === "Late").length;
        return Math.round((presentCount / data.length) * 100);
    } catch (error) {
        console.error("Error calculating total attendance:", error);
        return 0;
    }
}

async function calculateGPA(studentId) {
    try {
        const response = await fetch(
            `${SUPABASE_URL}/rest/v1/exam_results?student_id=eq.${studentId}&select=score`,
            { headers }
        );
        const data = await response.json();
        if (!data || data.length === 0) return { gpa: 0, avgScore: 0 };

        const avgScore = Math.round(data.reduce((sum, r) => sum + (r.score || 0), 0) / data.length);
        // Convert percentage to 4.0 GPA scale
        const gpa = (avgScore / 100) * 4.0;
        return { gpa: Math.round(gpa * 10) / 10, avgScore };
    } catch (error) {
        console.error("Error calculating GPA:", error);
        return { gpa: 0, avgScore: 0 };
    }
}

function renderChildrenListCards(childrenProfiles) {
    const container = document.getElementById("childrenListContainer");
    const loading = document.getElementById("childrenListLoading");

    if (loading) loading.remove();

    if (childrenProfiles.length === 0) {
        showChildrenListEmpty("No children found.");
        return;
    }

    childrenProfiles.forEach(child => {
        const cardHTML = createChildProfileCard(child);
        container.insertAdjacentHTML("beforeend", cardHTML);
    });
}

function createChildProfileCard(child) {
    const initials = getInitials(child.studentName);
    const avatarColor = getAvatarColor(child.studentName);

    const statusBadge = child.status === "Studying" || child.status === "Active"
        ? `<span class="badge bg-success rounded-pill px-2 py-1 ms-2">Active</span>`
        : `<span class="badge bg-secondary rounded-pill px-2 py-1 ms-2">${child.status}</span>`;

    const dob = child.dateOfBirth
        ? new Date(child.dateOfBirth).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })
        : "N/A";

    return `
    <div class="children-list-card card border-0 shadow-sm mb-4" data-name="${child.studentName.toLowerCase()}">
        <div class="card-body p-4">
            <!-- Header: Avatar + Name + Status + Grade + Admission -->
            <div class="d-flex align-items-center gap-3 mb-4">
                <div class="child-avatar-lg rounded-circle d-flex align-items-center justify-content-center text-white fw-bold" style="background-color: ${avatarColor}; width: 55px; height: 55px; font-size: 1rem;">
                    ${initials}
                </div>
                <div>
                    <div class="d-flex align-items-center">
                        <h5 class="mb-0 fw-bold">${child.studentName}</h5>
                        ${statusBadge}
                    </div>
                    <small class="text-muted">${child.className}${child.sectionName ? ' – Section ' + child.sectionName : ''} &middot; Admission No: ${child.studentCode}</small>
                </div>
            </div>

            <!-- Profile Info Row -->
            <div class="row g-3 mb-4">
                <div class="col-md-4">
                    <small class="text-muted d-block">Date of Birth</small>
                    <span class="fw-semibold">${dob}</span>
                </div>
                <div class="col-md-4">
                    <small class="text-muted d-block">School</small>
                    <span class="fw-semibold">Westfield Academy</span>
                </div>
                <div class="col-md-4">
                    <small class="text-muted d-block">Class Teacher</small>
                    <span class="fw-semibold">${child.classTeacher}</span>
                </div>
            </div>

            <!-- 3 Metric Cards -->
            <div class="row g-3 mb-4">
                <div class="col-md-4">
                    <div class="metric-card bg-primary-subtle rounded-3 p-3 text-center">
                        <h4 class="fw-bold text-primary mb-0">${child.gpa}</h4>
                        <small class="text-muted">GPA</small>
                    </div>
                </div>
                <div class="col-md-4">
                    <div class="metric-card bg-success-subtle rounded-3 p-3 text-center">
                        <h4 class="fw-bold text-success mb-0">${child.attendanceRate}%</h4>
                        <small class="text-muted">Attendance</small>
                    </div>
                </div>
                <div class="col-md-4">
                    <div class="metric-card bg-info-subtle rounded-3 p-3 text-center">
                        <h4 class="fw-bold text-info mb-0">${child.gradeLetter}</h4>
                        <small class="text-muted">Grade ${child.avgScore ? `(${child.avgScore}%)` : ''}</small>
                    </div>
                </div>
            </div>

            <!-- Contact Information -->
            <div class="contact-info-box border rounded-3 p-3">
                <h6 class="fw-semibold mb-3">Contact Information</h6>
                <div class="d-flex flex-column gap-2">
                    <div class="d-flex align-items-center gap-2">
                        <i class="bi bi-telephone text-muted"></i>
                        <span class="small">${child.phone}</span>
                    </div>
                    <div class="d-flex align-items-center gap-2">
                        <i class="bi bi-envelope text-muted"></i>
                        <span class="small">${child.email}</span>
                    </div>
                    <div class="d-flex align-items-center gap-2">
                        <i class="bi bi-geo-alt text-muted"></i>
                        <span class="small">${child.currentAddress}</span>
                    </div>
                </div>
            </div>
        </div>
    </div>`;
}

function filterChildrenList(query, childrenProfiles) {
    const cards = document.querySelectorAll(".children-list-card");
    const lowerQuery = query.toLowerCase().trim();
    cards.forEach(card => {
        const name = card.getAttribute("data-name");
        if (name.includes(lowerQuery)) {
            card.style.display = "";
        } else {
            card.style.display = "none";
        }
    });
}

function showChildrenListEmpty(message) {
    const loading = document.getElementById("childrenListLoading");
    if (loading) loading.remove();
    const emptyState = document.getElementById("childrenListEmpty");
    if (emptyState) {
        emptyState.classList.remove("d-none");
        const p = emptyState.querySelector("p");
        if (p) p.textContent = message;
    }
}

// parent children list finish

// parent shared functions start
// ============================================================ //
// ====== SHARED DATA FETCHING FUNCTIONS ====== //
// ============================================================ //

async function fetchParentByUserId(userId) {
    try {
        const response = await fetch(
            `${SUPABASE_URL}/rest/v1/parents?user_id=eq.${userId}&select=*`,
            { headers }
        );
        const data = await response.json();
        return data && data.length > 0 ? data[0] : null;
    } catch (error) {
        console.error("Error fetching parent:", error);
        return null;
    }
}

async function fetchChildrenByParentId(parentId) {
    try {
        const response = await fetch(
            `${SUPABASE_URL}/rest/v1/student_parents?parent_id=eq.${parentId}&select=student_id,students(student_id,user_id,student_code,date_of_birth,enrollment_date,status,users(full_name,gender,email))`,
            { headers }
        );
        const data = await response.json();
        return data || [];
    } catch (error) {
        console.error("Error fetching children:", error);
        return [];
    }
}

async function buildChildData(childLink) {
    const student = childLink.students;
    const studentId = student.student_id;
    const studentName = student.users ? student.users.full_name : "Unknown";

    const enrollment = await fetchEnrollment(studentId);
    const attendance = await fetchRecentAttendance(studentId);
    const attendanceRate = await calculateAttendanceRate(studentId);
    const grades = await fetchLatestGrades(studentId);
    const feeStatus = await checkFeeStatus(studentId);

    return {
        studentId,
        studentName,
        studentCode: student.student_code,
        gender: student.users ? student.users.gender : "",
        className: enrollment ? enrollment.className : "N/A",
        sectionName: enrollment ? enrollment.sectionName : "",
        recentAttendance: attendance,
        attendanceRate,
        grades,
        feeStatus,
        avgScore: grades.length > 0
            ? Math.round(grades.reduce((sum, g) => sum + g.score, 0) / grades.length)
            : 0
    };
}

async function fetchEnrollment(studentId) {
    try {
        const response = await fetch(
            `${SUPABASE_URL}/rest/v1/enrollments?student_id=eq.${studentId}&status=eq.Active&select=*,classes(class_id,class_name),sections(section_name)&order=enrollment_date.desc&limit=1`,
            { headers }
        );
        const data = await response.json();
        if (data && data.length > 0) {
            return {
                classId: data[0].classes ? data[0].classes.class_id : null,
                className: data[0].classes ? data[0].classes.class_name : "N/A",
                sectionName: data[0].sections ? data[0].sections.section_name : ""
            };
        }
        return null;
    } catch (error) {
        console.error("Error fetching enrollment:", error);
        return null;
    }
}

async function fetchRecentAttendance(studentId) {
    try {
        const response = await fetch(
            `${SUPABASE_URL}/rest/v1/attendance?student_id=eq.${studentId}&select=attendance_date,status&order=attendance_date.desc&limit=5`,
            { headers }
        );
        const data = await response.json();
        return data || [];
    } catch (error) {
        console.error("Error fetching attendance:", error);
        return [];
    }
}

async function calculateAttendanceRate(studentId) {
    try {
        const now = new Date();
        const firstDay = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().split("T")[0];
        const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().split("T")[0];

        const response = await fetch(
            `${SUPABASE_URL}/rest/v1/attendance?student_id=eq.${studentId}&attendance_date=gte.${firstDay}&attendance_date=lte.${lastDay}&select=status`,
            { headers }
        );
        const data = await response.json();
        if (!data || data.length === 0) return 0;
        const presentCount = data.filter(a => a.status === "Present" || a.status === "Late").length;
        return Math.round((presentCount / data.length) * 100);
    } catch (error) {
        console.error("Error calculating attendance rate:", error);
        return 0;
    }
}

async function fetchLatestGrades(studentId) {
    try {
        const response = await fetch(
            `${SUPABASE_URL}/rest/v1/exam_results?student_id=eq.${studentId}&select=score,grade,subjects(subject_name),exams(exam_name)&order=result_id.desc&limit=5`,
            { headers }
        );
        const data = await response.json();
        if (!data || data.length === 0) return [];
        return data.map(item => {
            let grade = item.grade;
            if (!grade || grade === "N/A") {
                grade = scoreToGrade(item.score);
            }
            return {
                subjectName: item.subjects ? item.subjects.subject_name : "Unknown",
                score: item.score || 0,
                grade: grade || "N/A",
                examName: item.exams ? item.exams.exam_name : ""
            };
        });
    } catch (error) {
        console.error("Error fetching grades:", error);
        return [];
    }
}

async function checkFeeStatus(studentId) {
    try {
        const response = await fetch(
            `${SUPABASE_URL}/rest/v1/fee_payments?student_id=eq.${studentId}&payment_status=in.(Unpaid,Partial)&select=payment_id`,
            { headers }
        );
        const data = await response.json();
        return {
            hasDue: data && data.length > 0,
            dueCount: data ? data.length : 0
        };
    } catch (error) {
        console.error("Error checking fee status:", error);
        return { hasDue: false, dueCount: 0 };
    }
}

// ====== SHARED CALCULATION FUNCTIONS ====== //

function calculateOverallAttendance(childrenData) {
    if (childrenData.length === 0) return 0;
    const total = childrenData.reduce((sum, c) => sum + c.attendanceRate, 0);
    return Math.round(total / childrenData.length);
}

function calculateAvgGradeScore(childrenData) {
    const allScores = childrenData.filter(c => c.avgScore > 0);
    if (allScores.length === 0) return 0;
    const total = allScores.reduce((sum, c) => sum + c.avgScore, 0);
    return Math.round(total / allScores.length);
}

function countFeesDue(childrenData) {
    return childrenData.filter(c => c.feeStatus.hasDue).length;
}

// ====== SHARED UTILITY FUNCTIONS ====== //

function getInitials(name) {
    if (!name) return "?";
    const parts = name.trim().split(" ");
    if (parts.length >= 2) {
        return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }
    return parts[0][0].toUpperCase();
}

function getAvatarColor(name) {
    const colors = ["#4F46E5", "#0891B2", "#059669", "#D97706", "#DC2626", "#7C3AED", "#2563EB"];
    let hash = 0;
    for (let i = 0; i < name.length; i++) {
        hash = name.charCodeAt(i) + ((hash << 5) - hash);
    }
    return colors[Math.abs(hash) % colors.length];
}

function getGradeColor(score) {
    if (score >= 90) return "bg-success";
    if (score >= 80) return "bg-primary";
    if (score >= 70) return "bg-info";
    if (score >= 60) return "bg-warning";
    return "bg-danger";
}

// parent shared functions finish

// parent attendance start
// ============================================================ //
// ====== ATTENDANCE PAGE (attendance.html) LOGIC ====== //
// ============================================================ //

async function loadAttendancePage() {
    try {
        const userId = sessionStorage.getItem("userId");

        if (!userId) {
            showAttendanceEmpty("Please log in to view attendance records.");
            return;
        }

        const parent = await fetchParentByUserId(userId);
        if (!parent) {
            showAttendanceEmpty("No parent profile found for your account.");
            return;
        }

        const children = await fetchChildrenByParentId(parent.parent_id);
        if (!children || children.length === 0) {
            showAttendanceEmpty("No children linked to your account yet.");
            return;
        }

        // Build attendance data for each child
        const attendanceData = [];
        for (const child of children) {
            const data = await buildAttendanceData(child);
            attendanceData.push(data);
        }

        renderAttendancePage(attendanceData);
    } catch (error) {
        console.error("Attendance Page Error:", error);
        showAttendanceEmpty("An error occurred while loading attendance data.");
    }
}

async function buildAttendanceData(childLink) {
    const student = childLink.students;
    const studentId = student.student_id;
    const studentName = student.users ? student.users.full_name : "Unknown";

    // Get enrollment for class/section
    const enrollment = await fetchEnrollment(studentId);

    // Get ALL attendance records for this student
    const allAttendance = await fetchAllAttendance(studentId);

    // Calculate totals
    const totalDays = allAttendance.length;
    const daysPresent = allAttendance.filter(a => a.status === "Present").length;
    const daysAbsent = allAttendance.filter(a => a.status === "Absent").length;
    const daysLate = allAttendance.filter(a => a.status === "Late").length;
    const attendancePercent = totalDays > 0 ? Math.round((daysPresent / totalDays) * 100) : 0;

    // Group by month for monthly trend
    const monthlyTrend = groupAttendanceByMonth(allAttendance);

    return {
        studentId,
        studentName,
        className: enrollment ? enrollment.className : "N/A",
        sectionName: enrollment ? enrollment.sectionName : "",
        daysPresent,
        daysAbsent,
        daysLate,
        totalDays,
        attendancePercent,
        monthlyTrend
    };
}

async function fetchAllAttendance(studentId) {
    try {
        const response = await fetch(
            `${SUPABASE_URL}/rest/v1/attendance?student_id=eq.${studentId}&select=attendance_date,status&order=attendance_date.asc`,
            { headers }
        );
        const data = await response.json();
        return data || [];
    } catch (error) {
        console.error("Error fetching all attendance:", error);
        return [];
    }
}

function groupAttendanceByMonth(records) {
    const months = {};

    records.forEach(record => {
        const date = new Date(record.attendance_date);
        const monthKey = date.toLocaleString("en-US", { month: "long" });
        const yearMonth = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;

        if (!months[yearMonth]) {
            months[yearMonth] = { monthName: monthKey, total: 0, present: 0 };
        }
        months[yearMonth].total++;
        if (record.status === "Present" || record.status === "Late") {
            months[yearMonth].present++;
        }
    });

    // Sort by date and return last 3 months
    const sorted = Object.entries(months)
        .sort((a, b) => a[0].localeCompare(b[0]))
        .slice(-3)
        .map(([key, val]) => val);

    return sorted;
}

function renderAttendancePage(attendanceData) {
    const container = document.getElementById("attendancePageContainer");
    const loading = document.getElementById("attendancePageLoading");

    if (loading) loading.remove();

    if (attendanceData.length === 0) {
        showAttendanceEmpty("No attendance data found.");
        return;
    }

    attendanceData.forEach(child => {
        const cardHTML = createAttendanceCard(child);
        container.insertAdjacentHTML("beforeend", cardHTML);
    });
}

function createAttendanceCard(child) {
    const initials = getInitials(child.studentName);
    const avatarColor = getAvatarColor(child.studentName);

    // Attendance percentage badge color
    let badgeClass = "bg-success";
    if (child.attendancePercent < 80) badgeClass = "bg-danger";
    else if (child.attendancePercent < 90) badgeClass = "bg-warning";

    // Monthly trend bars
    const monthlyHTML = renderMonthlyTrend(child.monthlyTrend);

    return `
    <div class="attendance-card card border-0 shadow-sm mb-4">
        <div class="card-body p-4">
            <!-- Header: Avatar + Name + Attendance Badge -->
            <div class="d-flex justify-content-between align-items-center mb-4">
                <div class="d-flex align-items-center gap-3">
                    <div class="child-avatar rounded-circle d-flex align-items-center justify-content-center text-white fw-bold" style="background-color: ${avatarColor}; width: 45px; height: 45px;">
                        ${initials}
                    </div>
                    <div>
                        <h6 class="mb-0 fw-bold">${child.studentName}</h6>
                        <small class="text-muted">${child.className}${child.sectionName ? ' – Section ' + child.sectionName : ''}</small>
                    </div>
                </div>
                <span class="badge ${badgeClass} rounded-pill px-3 py-2 fw-semibold">${child.attendancePercent}% Attendance</span>
            </div>

            <!-- Stats Cards Row -->
            <div class="row g-3 mb-4">
                <div class="col-md-4">
                    <div class="attendance-stat-card stat-present rounded-3 p-3 text-center">
                        <h3 class="fw-bold mb-1 text-success">${child.daysPresent}</h3>
                        <small class="text-muted">Days Present</small>
                    </div>
                </div>
                <div class="col-md-4">
                    <div class="attendance-stat-card stat-absent rounded-3 p-3 text-center">
                        <h3 class="fw-bold mb-1 text-danger">${child.daysAbsent}</h3>
                        <small class="text-muted">Days Absent</small>
                    </div>
                </div>
                <div class="col-md-4">
                    <div class="attendance-stat-card stat-late rounded-3 p-3 text-center">
                        <h3 class="fw-bold mb-1 text-warning">${child.daysLate}</h3>
                        <small class="text-muted">Late Arrivals</small>
                    </div>
                </div>
            </div>

            <!-- Monthly Trend -->
            <div class="monthly-trend">
                <h6 class="fw-semibold mb-3">Monthly Trend</h6>
                ${monthlyHTML}
            </div>
        </div>
    </div>`;
}

function renderMonthlyTrend(monthlyTrend) {
    if (!monthlyTrend || monthlyTrend.length === 0) {
        return `<p class="text-muted small">No monthly data available.</p>`;
    }

    let html = "";
    monthlyTrend.forEach(month => {
        const percent = month.total > 0 ? Math.round((month.present / month.total) * 100) : 0;
        html += `
        <div class="d-flex align-items-center gap-3 mb-3">
            <span class="trend-month-label small fw-medium">${month.monthName}</span>
            <div class="flex-grow-1">
                <div class="trend-progress-bar rounded-pill">
                    <div class="trend-progress-fill rounded-pill" style="width: ${percent}%"></div>
                </div>
            </div>
            <span class="small text-muted fw-medium trend-days-label">${month.present}/${month.total} days</span>
        </div>`;
    });

    return html;
}

function showAttendanceEmpty(message) {
    const loading = document.getElementById("attendancePageLoading");
    if (loading) loading.remove();
    const emptyState = document.getElementById("attendancePageEmpty");
    if (emptyState) {
        emptyState.classList.remove("d-none");
        const p = emptyState.querySelector("p");
        if (p) p.textContent = message;
    }
}

// parent attendance finish

// parent report card start
// ============================================================ //
// ====== REPORT CARD PAGE (report_card.html) LOGIC ====== //
// ============================================================ //

async function loadReportCardPage() {
    try {
        const userId = sessionStorage.getItem("userId");

        if (!userId) {
            showReportCardEmpty("Please log in to view report cards.");
            return;
        }

        const parent = await fetchParentByUserId(userId);
        if (!parent) {
            showReportCardEmpty("No parent profile found for your account.");
            return;
        }

        const children = await fetchChildrenByParentId(parent.parent_id);
        if (!children || children.length === 0) {
            showReportCardEmpty("No children linked to your account yet.");
            return;
        }

        // Build report card data for each child
        const reportCards = [];
        for (const child of children) {
            const report = await buildReportCardData(child);
            reportCards.push(report);
        }

        renderReportCardPage(reportCards);
    } catch (error) {
        console.error("Report Card Page Error:", error);
        showReportCardEmpty("An error occurred while loading report cards.");
    }
}

async function buildReportCardData(childLink) {
    const student = childLink.students;
    const studentId = student.student_id;
    const studentName = student.users ? student.users.full_name : "Unknown";

    // Get enrollment for class/section
    const enrollment = await fetchEnrollment(studentId);

    // Get class teacher
    const classTeacher = await fetchClassTeacher(enrollment);

    // Get latest exam info
    const latestExam = await fetchLatestExam();

    // Get exam results (all subjects for latest exam)
    const examResults = await fetchExamResultsForReport(studentId, latestExam ? latestExam.exam_id : null);

    // Calculate GPA from scores
    const gpa = examResults.length > 0
        ? Math.round(((examResults.reduce((sum, r) => sum + r.score, 0) / examResults.length) / 100) * 4.0 * 10) / 10
        : 0;

    // Get class rank (count students with higher avg in same class)
    const classRank = await fetchClassRank(studentId, enrollment);

    // Get total students in class
    const totalInClass = await fetchTotalStudentsInClass(enrollment);

    // Get teacher comment from reports table
    const teacherComment = await fetchTeacherComment(studentId);

    return {
        studentId,
        studentName,
        className: enrollment ? enrollment.className : "N/A",
        sectionName: enrollment ? enrollment.sectionName : "",
        classTeacher,
        examName: latestExam ? latestExam.exam_name : "N/A",
        examResults,
        gpa,
        classRank,
        totalInClass,
        subjectCount: examResults.length,
        teacherComment
    };
}

async function fetchLatestExam() {
    try {
        const response = await fetch(
            `${SUPABASE_URL}/rest/v1/exams?status=eq.Completed&select=exam_id,exam_name,start_date&order=start_date.desc&limit=1`,
            { headers }
        );
        const data = await response.json();
        return data && data.length > 0 ? data[0] : null;
    } catch (error) {
        console.error("Error fetching latest exam:", error);
        return null;
    }
}

async function fetchExamResultsForReport(studentId, examId) {
    try {
        let url = `${SUPABASE_URL}/rest/v1/exam_results?student_id=eq.${studentId}&select=score,grade,remarks,subjects(subject_name),exams(exam_name)&order=result_id.asc`;
        if (examId) {
            url = `${SUPABASE_URL}/rest/v1/exam_results?student_id=eq.${studentId}&exam_id=eq.${examId}&select=score,grade,remarks,subjects(subject_name),exams(exam_name)&order=result_id.asc`;
        }
        const response = await fetch(url, { headers });
        const data = await response.json();

        if (!data || data.length === 0) return [];

        return data.map(item => {
            let grade = item.grade;
            if (!grade || grade === "N/A") {
                grade = scoreToGrade(item.score);
            }
            let examTitle = item.exams ? item.exams.exam_name : "";
            if (examTitle.toLowerCase().includes("midterm")) examTitle = "Midterm";
            else if (examTitle.toLowerCase().includes("final")) examTitle = "Final";
            return {
                subjectName: item.subjects ? item.subjects.subject_name : "Unknown",
                score: item.score || 0,
                grade: grade || "N/A",
                remarks: item.remarks || "",
                examName: examTitle
            };
        });
    } catch (error) {
        console.error("Error fetching exam results for report:", error);
        return [];
    }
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

async function fetchClassRank(studentId, enrollment) {
    if (!enrollment || !enrollment.classId) return "N/A";
    try {
        // Get all students in same class with their average scores
        const response = await fetch(
            `${SUPABASE_URL}/rest/v1/enrollments?class_id=eq.${enrollment.classId}&status=eq.Active&select=student_id`,
            { headers }
        );
        const enrollments = await response.json();
        if (!enrollments || enrollments.length === 0) return "N/A";

        // Get average score for each student
        const studentScores = [];
        for (const enr of enrollments) {
            const scoreResp = await fetch(
                `${SUPABASE_URL}/rest/v1/exam_results?student_id=eq.${enr.student_id}&select=score&order=result_id.desc&limit=10`,
                { headers }
            );
            const scores = await scoreResp.json();
            if (scores && scores.length > 0) {
                const avg = scores.reduce((sum, s) => sum + (s.score || 0), 0) / scores.length;
                studentScores.push({ studentId: enr.student_id, avg });
            }
        }

        // Sort by average descending
        studentScores.sort((a, b) => b.avg - a.avg);

        // Find rank of current student
        const rank = studentScores.findIndex(s => s.studentId === studentId) + 1;
        return rank > 0 ? rank : "N/A";
    } catch (error) {
        console.error("Error calculating class rank:", error);
        return "N/A";
    }
}

async function fetchTotalStudentsInClass(enrollment) {
    if (!enrollment || !enrollment.classId) return 0;
    try {
        const response = await fetch(
            `${SUPABASE_URL}/rest/v1/enrollments?class_id=eq.${enrollment.classId}&status=eq.Active&select=student_id`,
            { headers }
        );
        const data = await response.json();
        return data ? data.length : 0;
    } catch (error) {
        console.error("Error fetching total students:", error);
        return 0;
    }
}

async function fetchTeacherComment(studentId) {
    try {
        // Try to get from reports table
        const response = await fetch(
            `${SUPABASE_URL}/rest/v1/reports?report_type=eq.Student&select=file_path&order=created_at.desc&limit=1`,
            { headers }
        );
        const data = await response.json();
        // If reports have comments stored, return them
        // Otherwise return a default empty
        if (data && data.length > 0 && data[0].file_path) {
            return data[0].file_path;
        }
        return "";
    } catch (error) {
        console.error("Error fetching teacher comment:", error);
        return "";
    }
}

function renderReportCardPage(reportCards) {
    const container = document.getElementById("reportCardPageContainer");
    const loading = document.getElementById("reportCardPageLoading");

    if (loading) loading.remove();

    // Filter out children with no exam results
    const validReports = reportCards.filter(r => r.examResults.length > 0);

    if (validReports.length === 0) {
        showReportCardEmpty("Report cards have not been published yet.");
        return;
    }

    validReports.forEach(report => {
        const cardHTML = createReportCard(report);
        container.insertAdjacentHTML("beforeend", cardHTML);
    });
}

function createReportCard(report) {
    const initials = getInitials(report.studentName);
    const avatarColor = getAvatarColor(report.studentName);

    // Build subjects table rows
    const tableRows = report.examResults.map(result => {
        const gradeBadgeColor = getGradeBadgeColor(result.grade);
        return `
        <tr>
            <td class="fw-medium">${result.subjectName}</td>
            <td>${result.score}%</td>
            <td><span class="grade-badge ${gradeBadgeColor}">${result.grade}</span></td>
            <td class="text-muted">${result.examName || result.remarks}</td>
        </tr>`;
    }).join("");

    // Teacher comment section
    const commentHTML = report.teacherComment
        ? `<div class="teacher-comment-box mt-4">
            <h6 class="fw-semibold mb-2">Teacher's Comment</h6>
            <p class="mb-0 small">${report.teacherComment}</p>
           </div>`
        : "";

    // Rank display
    const rankDisplay = report.classRank !== "N/A"
        ? `${getOrdinal(report.classRank)} / ${report.totalInClass}`
        : "N/A";

    return `
    <div class="report-card-item card border-0 shadow-sm mb-4">
        <div class="card-body p-4">
            <!-- Header: Avatar + Info + Download Button -->
            <div class="d-flex justify-content-between align-items-center mb-4">
                <div class="d-flex align-items-center gap-3">
                    <div class="child-avatar rounded-circle d-flex align-items-center justify-content-center text-white fw-bold" style="background-color: ${avatarColor}; width: 45px; height: 45px;">
                        ${initials}
                    </div>
                    <div>
                        <h6 class="mb-0 fw-bold">${report.studentName}</h6>
                        <small class="text-muted">${report.className}${report.sectionName ? ' – Section ' + report.sectionName : ''} &middot; ${report.examName} &middot; Class Teacher: ${report.classTeacher}</small>
                    </div>
                </div>
                <button class="btn btn-primary btn-sm rounded-pill px-3" onclick="downloadReportPDF('${report.studentName}')">
                    <i class="bi bi-download me-1"></i> Download PDF
                </button>
            </div>

            <!-- 3 Metrics Summary -->
            <div class="row g-3 mb-4">
                <div class="col-md-4">
                    <div class="report-metric-card bg-primary-subtle rounded-3 p-3 text-center">
                        <h4 class="fw-bold text-primary mb-0">${report.gpa}</h4>
                        <small class="text-muted">GPA</small>
                    </div>
                </div>
                <div class="col-md-4">
                    <div class="report-metric-card bg-info-subtle rounded-3 p-3 text-center">
                        <h4 class="fw-bold text-info mb-0">${rankDisplay}</h4>
                        <small class="text-muted">Class Rank</small>
                    </div>
                </div>
                <div class="col-md-4">
                    <div class="report-metric-card bg-success-subtle rounded-3 p-3 text-center">
                        <h4 class="fw-bold text-success mb-0">${report.subjectCount}</h4>
                        <small class="text-muted">Subjects</small>
                    </div>
                </div>
            </div>

            <!-- Subjects Table -->
            <div class="table-responsive">
                <table class="table report-table align-middle">
                    <thead>
                        <tr>
                            <th class="text-muted small fw-semibold">Subject</th>
                            <th class="text-muted small fw-semibold">Score</th>
                            <th class="text-muted small fw-semibold">Grade</th>
                            <th class="text-muted small fw-semibold">Exam</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${tableRows}
                    </tbody>
                </table>
            </div>

            <!-- Teacher's Comment -->
            ${commentHTML}
        </div>
    </div>`;
}

function getGradeBadgeColor(grade) {
    switch (grade) {
        case "A+": case "A": return "grade-badge-green";
        case "A-": return "grade-badge-green";
        case "B+": case "B": return "grade-badge-blue";
        case "B-": return "grade-badge-blue";
        case "C+": case "C": return "grade-badge-yellow";
        case "C-": return "grade-badge-yellow";
        case "D": return "grade-badge-orange";
        case "F": return "grade-badge-red";
        default: return "grade-badge-blue";
    }
}

function getOrdinal(n) {
    const num = parseInt(n);
    if (isNaN(num)) return n;
    const s = ["th", "st", "nd", "rd"];
    const v = num % 100;
    return num + (s[(v - 20) % 10] || s[v] || s[0]);
}

function downloadReportPDF(studentName) {
    alert(`Download PDF feature for ${studentName} - Coming soon! This requires a PDF generation library.`);
}

function showReportCardEmpty(message) {
    const loading = document.getElementById("reportCardPageLoading");
    if (loading) loading.remove();
    const emptyState = document.getElementById("reportCardPageEmpty");
    if (emptyState) {
        emptyState.classList.remove("d-none");
        const p = emptyState.querySelector("p");
        if (p) p.textContent = message;
    }
}

// parent report card finish

// parent fee payments start
// ============================================================ //
// ====== FEE PAYMENTS PAGE (fee_payments.html) LOGIC ====== //
// ============================================================ //

async function loadFeePaymentsPage() {
    try {
        const userId = sessionStorage.getItem("userId");

        if (!userId) {
            showFeePageEmpty("Please log in to view fee payments.");
            return;
        }

        const parent = await fetchParentByUserId(userId);
        if (!parent) {
            showFeePageEmpty("No parent profile found for your account.");
            return;
        }

        const children = await fetchChildrenByParentId(parent.parent_id);
        if (!children || children.length === 0) {
            showFeePageEmpty("No children linked to your account yet.");
            return;
        }

        // Build fee data for each child
        const feeData = [];
        for (const child of children) {
            const data = await buildFeeData(child);
            feeData.push(data);
        }

        // Check for outstanding balance and show alert
        renderOutstandingAlert(feeData);

        // Render fee cards
        renderFeePaymentsPage(feeData);
    } catch (error) {
        console.error("Fee Payments Page Error:", error);
        showFeePageEmpty("An error occurred while loading fee data.");
    }
}

async function buildFeeData(childLink) {
    const student = childLink.students;
    const studentId = student.student_id;
    const studentName = student.users ? student.users.full_name : "Unknown";

    // Get enrollment for class/section
    const enrollment = await fetchEnrollment(studentId);

    // Get all fee payments for this student
    const payments = await fetchFeePayments(studentId);

    // Calculate overdue amount
    const overduePayments = payments.filter(p => p.payment_status === "Unpaid" || p.payment_status === "Overdue");
    const overdueAmount = overduePayments.reduce((sum, p) => sum + (p.amount_paid || p.fee_amount || 0), 0);

    // Determine overall status
    const hasOverdue = overduePayments.length > 0;

    return {
        studentId,
        studentName,
        className: enrollment ? enrollment.className : "N/A",
        sectionName: enrollment ? enrollment.sectionName : "",
        payments,
        hasOverdue,
        overdueAmount
    };
}

async function fetchFeePayments(studentId) {
    try {
        const response = await fetch(
            `${SUPABASE_URL}/rest/v1/fee_payments?student_id=eq.${studentId}&select=payment_id,payment_date,amount_paid,payment_method,payment_status,receipt_no,fee_type_id,fee_types(fee_name,amount)&order=payment_id.asc`,
            { headers }
        );
        const data = await response.json();
        return data || [];
    } catch (error) {
        console.error("Error fetching fee payments:", error);
        return [];
    }
}

function renderOutstandingAlert(feeData) {
    const alertContainer = document.getElementById("outstandingBalanceAlert");
    if (!alertContainer) return;

    // Find children with overdue fees
    const overdueChildren = feeData.filter(c => c.hasOverdue);

    if (overdueChildren.length === 0) {
        alertContainer.classList.add("d-none");
        return;
    }

    // Show the first overdue child in the alert
    const firstOverdue = overdueChildren[0];
    const totalOverdue = overdueChildren.reduce((sum, c) => sum + c.overdueAmount, 0);

    alertContainer.classList.remove("d-none");
    alertContainer.innerHTML = `
    <div class="outstanding-alert d-flex justify-content-between align-items-center mb-4">
        <div class="d-flex align-items-center gap-3">
            <div class="alert-icon-circle">
                <i class="bi bi-exclamation-triangle-fill"></i>
            </div>
            <div>
                <h6 class="mb-0 fw-bold">Outstanding Balance</h6>
                <small class="text-muted">You have an overdue payment of <strong>$${formatCurrency(totalOverdue)}</strong> for ${firstOverdue.studentName}.</small>
            </div>
        </div>
        <button class="btn btn-warning btn-sm rounded-pill px-3 fw-semibold" onclick="handlePayNow()">
            <i class="bi bi-credit-card me-1"></i> Pay Now
        </button>
    </div>`;
}

function renderFeePaymentsPage(feeData) {
    const container = document.getElementById("feePageContainer");
    const loading = document.getElementById("feePageLoading");

    if (loading) loading.remove();

    if (feeData.length === 0) {
        showFeePageEmpty("No fee records found.");
        return;
    }

    feeData.forEach(child => {
        const cardHTML = createFeeCard(child);
        container.insertAdjacentHTML("beforeend", cardHTML);
    });
}

function createFeeCard(child) {
    const initials = getInitials(child.studentName);
    const avatarColor = getAvatarColor(child.studentName);

    // Status badge for the header
    let statusBadge = "";
    if (child.hasOverdue) {
        statusBadge = `
            <div class="d-flex align-items-center gap-2">
                <span class="text-danger fw-bold small">$${formatCurrency(child.overdueAmount)} due</span>
                <button class="btn btn-primary btn-sm rounded-pill px-3" onclick="handlePayNow()">Pay Now</button>
            </div>`;
    } else {
        statusBadge = `<span class="badge fee-badge-allpaid rounded-pill px-3 py-2"><i class="bi bi-check-circle me-1"></i> All Paid</span>`;
    }

    // Build table rows
    const tableRows = child.payments.map(payment => {
        const feeName = payment.fee_types ? payment.fee_types.fee_name : "Tuition Fee";
        const feeAmount = payment.fee_types ? payment.fee_types.amount : payment.amount_paid;
        const dueDate = payment.payment_date ? formatDate(payment.payment_date) : "—";
        const paidOn = (payment.payment_status === "Paid" && payment.payment_date) ? formatDate(payment.payment_date) : "—";
        const statusHTML = getFeeStatusBadge(payment.payment_status);

        return `
        <tr>
            <td class="fw-medium">${feeName}</td>
            <td>$${formatCurrency(feeAmount)}</td>
            <td>${dueDate}</td>
            <td>${paidOn}</td>
            <td>${statusHTML}</td>
        </tr>`;
    }).join("");

    return `
    <div class="fee-card card border-0 shadow-sm mb-4">
        <div class="card-body p-4">
            <!-- Header: Avatar + Name + Status -->
            <div class="d-flex justify-content-between align-items-center mb-4">
                <div class="d-flex align-items-center gap-3">
                    <div class="child-avatar rounded-circle d-flex align-items-center justify-content-center text-white fw-bold" style="background-color: ${avatarColor}; width: 45px; height: 45px;">
                        ${initials}
                    </div>
                    <div>
                        <h6 class="mb-0 fw-bold">${child.studentName}</h6>
                        <small class="text-muted">${child.className}${child.sectionName ? ' – Section ' + child.sectionName : ''}</small>
                    </div>
                </div>
                ${statusBadge}
            </div>

            <!-- Fee Table -->
            <div class="table-responsive">
                <table class="table fee-table align-middle mb-0">
                    <thead>
                        <tr>
                            <th class="text-muted small fw-semibold">Term</th>
                            <th class="text-muted small fw-semibold">Amount</th>
                            <th class="text-muted small fw-semibold">Due Date</th>
                            <th class="text-muted small fw-semibold">Paid On</th>
                            <th class="text-muted small fw-semibold">Status</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${tableRows}
                    </tbody>
                </table>
            </div>
        </div>
    </div>`;
}

function getFeeStatusBadge(status) {
    switch (status) {
        case "Paid":
            return `<span class="badge fee-status-paid rounded-pill px-2 py-1"><i class="bi bi-check-circle-fill me-1"></i>Paid</span>`;
        case "Unpaid":
        case "Overdue":
            return `<span class="badge fee-status-overdue rounded-pill px-2 py-1"><i class="bi bi-exclamation-triangle-fill me-1"></i>Overdue</span>`;
        case "Partial":
            return `<span class="badge fee-status-upcoming rounded-pill px-2 py-1"><i class="bi bi-clock me-1"></i>Partial</span>`;
        default:
            return `<span class="badge fee-status-upcoming rounded-pill px-2 py-1"><i class="bi bi-clock me-1"></i>Upcoming</span>`;
    }
}

function formatCurrency(amount) {
    if (!amount) return "0";
    return Number(amount).toLocaleString("en-US");
}

function formatDate(dateStr) {
    if (!dateStr) return "—";
    const date = new Date(dateStr);
    return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function handlePayNow() {
    alert("Payment gateway integration coming soon! Please contact the school administration for now.");
}

function showFeePageEmpty(message) {
    const loading = document.getElementById("feePageLoading");
    if (loading) loading.remove();
    const emptyState = document.getElementById("feePageEmpty");
    if (emptyState) {
        emptyState.classList.remove("d-none");
        const p = emptyState.querySelector("p");
        if (p) p.textContent = message;
    }
}
// parent fee payments finish
