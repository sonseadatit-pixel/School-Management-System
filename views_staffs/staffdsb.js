let editingAnnouncementId = null;
let _studentRoleId = null;

async function getStudentRoleId() {
  if (_studentRoleId) return _studentRoleId;
  const { data } = await supabaseClient
    .from("roles")
    .select("role_id")
    .ilike("role_name", "student")
    .single();
  if (data?.role_id) {
    _studentRoleId = data.role_id;
  } else {
    const { data: allRoles } = await supabaseClient
      .from("roles")
      .select("role_id, role_name");
    const student = (allRoles || []).find(
      r => r.role_name?.toLowerCase() === "student"
    );
    _studentRoleId = student?.role_id || 4;
  }
  return _studentRoleId;
}

// staff auth start
 // AUTH / ROLE CHECK
 const role = (sessionStorage.getItem("userRole") || "").toLowerCase();
console.log("Current Role:", role);

if (role !== "staff") {
  alert("Access Denied!");
  window.location.href = "../login/login.html";
}

console.log("Staff dashboard loaded");
// staff auth finish

// staff dashboard start
const page = window.location.pathname.split('/').pop() || 'index.html';

document.addEventListener("DOMContentLoaded", async () => {
  if (page === 'index.html') {
    await loadTotalStudents();
    await loadFinanceStats();
    await loadPendingEnrollments();
    await loadUnpaidPayments();
  } else if (page.includes('enrollment')) {
    await loadStats();
    await loadDropdowns();
    await loadEnrollments();
  } else if (page.includes('fee_collection')) {
    await loadFeeStats();
    await loadFeeUnpaid();
    await loadPayments();
    await loadFeeTypesForModal();
  } else if (page.includes('parents')) {
    await loadParentsPage();
  } else if (page.includes('students')) {
    await loadStudentStats();
    await loadStudents();
  } else if (page.includes('announcements')) {
    const user = JSON.parse(sessionStorage.getItem("user"));
    if (user && user.role_name) {
      document.getElementById("createdByRole").value = user.role_name;
    }
    await loadAnnouncements();
  }
});

document.getElementById("pendingEnrollmentPrevPage")?.addEventListener("click", function () {
  if ((window._enrollmentPage || 1) > 1) {
    window._enrollmentPage--;
    renderPendingEnrollments();
  }
});

document.getElementById("pendingEnrollmentNextPage")?.addEventListener("click", function () {
  const data = window._enrollmentsData || [];
  const totalPages = Math.max(1, Math.ceil(data.length / (window._enrollmentPageSize || 10)));
  if ((window._enrollmentPage || 1) < totalPages) {
    window._enrollmentPage++;
    renderPendingEnrollments();
  }
});

document.getElementById("enrollmentPrevPage")?.addEventListener("click", function () {
  if ((window._enrollmentPage || 1) > 1) {
    window._enrollmentPage--;
    renderEnrollments();
  }
});

document.getElementById("enrollmentNextPage")?.addEventListener("click", function () {
  const data = window._enrollmentData || [];
  const totalPages = Math.max(1, Math.ceil(data.length / 15));
  if ((window._enrollmentPage || 1) < totalPages) {
    window._enrollmentPage++;
    renderEnrollments();
  }
});

 async function loadTotalStudents() {
  const { data, error } = await supabaseClient
    .from("students")
    .select("student_id");

  if (error) {
    console.error("Error loading students:", error.message);
    document.getElementById("totalStudents").innerText = "—";
    return;
  }
   console.log("Students fetched:", data);
  document.getElementById("totalStudents").innerText = data.length;
}
  // FINANCE STATS
 async function loadFinanceStats() {
  const today = new Date().toISOString().split("T")[0];

  // ✅ PAID TODAY (REAL SYSTEM)
  const { data: paidToday, error } = await supabaseClient
    .from("fee_payments")
    .select("amount_paid, student_id, payment_date")
    .eq("payment_status", "Paid")
    .gte("payment_date", today)
    .lte("payment_date", today);

  if (error) {
    console.error("Finance error:", error.message);
    return;
  }

  console.log("Paid today records:", paidToday);

  // ✅ Daily Collection = SUM money
  let totalPaid = 0;
  paidToday.forEach(p => totalPaid += Number(p.amount_paid || 0));
  document.getElementById("dailyCollection").innerText = `$${totalPaid}`;

  // ✅ Paid Today = NUMBER OF PAYMENTS (rows)
  document.getElementById("paidToday").innerText = paidToday.length;

  // ✅ Pending Payments (UNPAID)
  const { data: pending } = await supabaseClient
    .from("fee_payments")
    .select("amount_paid")
    .eq("payment_status", "Unpaid");

  let pendingTotal = 0;
  (pending || []).forEach(p => pendingTotal += Number(p.amount_paid || 0));
  document.getElementById("pendingPayments").innerText = `$${pendingTotal}`;
}
  // PENDING ENROLLMENTS
  async function loadPendingEnrollments() {
  const { data, error } = await supabaseClient
    .from("enrollments")
    .select(`
      enrollment_id,
      enrollment_date,
      status,
      students (
        student_id,
        users (
          full_name,
          phone
        )
      ),
      classes (class_name)
    `)
    .order("enrollment_id", { ascending: false })
    .limit(500);

  if (error) {
    console.error("Enrollments error:", error.message);
    const tbody = document.getElementById("pendingEnrollments");
    if (tbody) tbody.innerHTML = `<tr><td colspan="6" class="text-center text-muted">Error loading requests</td></tr>`;
    return;
  }

  window._enrollmentsData = data || [];
  window._enrollmentPage = 1;
  window._enrollmentPageSize = 10;
  renderPendingEnrollments();
}

function renderPendingEnrollments() {
  const tbody = document.getElementById("pendingEnrollments");
  if (!tbody) return;

  const data = window._enrollmentsData || [];
  const page = window._enrollmentPage || 1;
  const pageSize = window._enrollmentPageSize || 10;
  const totalPages = Math.max(1, Math.ceil(data.length / pageSize));

  if (page > totalPages) window._enrollmentPage = totalPages;
  const start = (page - 1) * pageSize;
  const pageData = data.slice(start, start + pageSize);

  if (!data.length) {
    tbody.innerHTML = `<tr><td colspan="6" class="text-center text-muted">No enrollment records</td></tr>`;
    document.getElementById("pendingEnrollmentPaginationInfo").textContent = "0 of 0";
    document.getElementById("pendingEnrollmentPrevPage").disabled = true;
    document.getElementById("pendingEnrollmentNextPage").disabled = true;
    return;
  }

  tbody.innerHTML = pageData.map(row => `
    <tr>
      <td>${row.students?.users?.full_name || "-"}</td>
      <td>${row.classes?.class_name || "-"}</td>
      <td>${row.enrollment_date}</td>
      <td>${row.students?.users?.phone || "-"}</td>
      <td><span class="badge bg-${row.status === "Pending" ? "warning" : row.status === "Active" ? "success" : "secondary"}">${row.status}</span></td>
      <td>
        ${row.status === "Pending"
          ? `<button class="btn btn-success btn-sm" onclick="approveEnrollment(${row.enrollment_id})">Approve</button>
             <button class="btn btn-danger btn-sm" onclick="rejectEnrollment(${row.enrollment_id})">Reject</button>`
          : `<span class="text-muted small">${row.status === "Active" ? "Approved" : "Closed"}</span>`}
      </td>
    </tr>
  `).join('');

  document.getElementById("pendingEnrollmentPaginationInfo").textContent =
    `${data.length > 0 ? start + 1 : 0}–${Math.min(start + pageSize, data.length)} of ${data.length}`;

  document.getElementById("pendingEnrollmentPrevPage").disabled = page <= 1;
  document.getElementById("pendingEnrollmentNextPage").disabled = page >= totalPages;
}

 // ACTIONS
 async function approveEnrollment(id) {
  await supabaseClient
    .from("enrollments")
    .update({ status: "Active" })
    .eq("enrollment_id", id);

  loadPendingEnrollments();
}

async function rejectEnrollment(id) {
  await supabaseClient
    .from("enrollments")
    .update({ status: "Rejected" })
    .eq("enrollment_id", id);

  loadPendingEnrollments();
}

// staff dashboard finish

// staff enrollment start
// =====================
// LOAD STATS (Enrollment)
// =====================
async function loadStats() {
  const { data, error } = await supabaseClient
    .from("enrollments")
    .select("status");

  if (error || !data) {
    document.getElementById("statTotal").innerText = "0";
    return;
  }

  document.getElementById("statTotal").innerText = data.length;
  document.getElementById("statPending").innerText = data.filter(e => e.status === "Pending").length;
  document.getElementById("statApproved").innerText = data.filter(e => e.status === "Approved").length;
  document.getElementById("statEnrolled").innerText = data.filter(e => e.status === "Enrolled").length;
  document.getElementById("statRejected").innerText = data.filter(e => e.status === "Rejected").length;
}

// =====================
// LOAD TABLE
// =====================

async function loadEnrollments() {
  let data, error;

  try {
    const res = await supabaseClient
      .from("enrollments")
      .select(`
        enrollment_id,
        enrollment_date,
        status,
        room_name,
        students (
          users (
            full_name,
            phone
          )
        ),
        classes (class_name)
      `);
    data = res.data;
    error = res.error;
  } catch (_) {
    const res = await supabaseClient
      .from("enrollments")
      .select(`
        enrollment_id,
        enrollment_date,
        status,
        students (
          users (
            full_name,
            phone
          )
        ),
        classes (class_name)
      `);
    data = res.data;
    error = res.error;
  }

  if (error || !data) {
    const tbody = document.getElementById("enrollmentTable");
    tbody.innerHTML = `<tr><td colspan="8" class="text-center text-muted">Error loading enrollments</td></tr>`;
    return;
  }

  window._enrollmentData = [];

  for (const row of data) {
    let subjects = [];
    try {
      const res = await supabaseClient
        .from("enrollment_subjects")
        .select(`
          subjects (subject_name, subject_code)
        `)
        .eq("enrollment_id", row.enrollment_id);
      if (!res.error) subjects = res.data || [];
      else console.warn("subjects fetch error:", res.error.message);
    } catch (e) {
      console.warn("subjects fetch exception:", e.message);
    }
    window._enrollmentData.push({ ...row, subjects });
  }

  populateEnrollmentFilters();
  renderEnrollments();
}

function populateEnrollmentFilters() {
  const classSelect = document.getElementById("enrollmentClassFilter");
  const roomSelect = document.getElementById("enrollmentRoomFilter");

  if (classSelect) {
    classSelect.innerHTML = '<option value="">All Classes</option>';
    (window._classes || []).forEach(c =>
      classSelect.innerHTML += `<option value="${c.class_name}">${c.class_name}</option>`
    );
  }

  if (roomSelect) {
    const rooms = new Set();
    (window._enrollmentData || []).forEach(r => {
      if (r.room_name) rooms.add(r.room_name);
    });
    roomSelect.innerHTML = '<option value="">All Rooms</option>';
    [...rooms].sort().forEach(r =>
      roomSelect.innerHTML += `<option value="${r}">${r}</option>`
    );
  }

  ["enrollmentSearch", "enrollmentClassFilter", "enrollmentRoomFilter", "enrollmentStatusFilter"].forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.removeEventListener("change", onEnrollmentFilterChange);
      el.addEventListener("change", onEnrollmentFilterChange);
    }
  });
  const searchEl = document.getElementById("enrollmentSearch");
  if (searchEl) {
    searchEl.removeEventListener("input", onEnrollmentFilterChange);
    searchEl.addEventListener("input", onEnrollmentFilterChange);
  }
}

function onEnrollmentFilterChange() {
  window._enrollmentPage = 1;
  renderEnrollments();
}

function renderEnrollments() {
  const search = (document.getElementById("enrollmentSearch")?.value || "").toLowerCase();
  const classFilter = document.getElementById("enrollmentClassFilter")?.value || "";
  const roomFilter = document.getElementById("enrollmentRoomFilter")?.value || "";
  const statusFilter = document.getElementById("enrollmentStatusFilter")?.value || "";

  const filtered = (window._enrollmentData || []).filter(row => {
    const name = (row.students?.users?.full_name || "").toLowerCase();
    const cls = row.classes?.class_name || "";
    const room = row.room_name || "";
    const status = row.status || "";

    if (search && !name.includes(search)) return false;
    if (classFilter && cls !== classFilter) return false;
    if (roomFilter && room !== roomFilter) return false;
    if (statusFilter && status !== statusFilter) return false;
    return true;
  });

  const page = window._enrollmentPage || 1;
  const pageSize = 15;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  if (page > totalPages) window._enrollmentPage = totalPages;
  const start = (page - 1) * pageSize;
  const pageData = filtered.slice(start, start + pageSize);

  const tbody = document.getElementById("enrollmentTable");
  tbody.innerHTML = "";

  if (!pageData.length) {
    tbody.innerHTML = `<tr><td colspan="8" class="text-center text-muted">No enrollments match your filters</td></tr>`;
    document.getElementById("enrollmentPaginationInfo").textContent = "0 of 0";
    document.getElementById("enrollmentPrevPage").disabled = true;
    document.getElementById("enrollmentNextPage").disabled = true;
    return;
  }

  for (const row of pageData) {
    const subjectLabels = (row.subjects || [])
      .map(s => {
        if (!s.subjects) return '<span class="badge bg-secondary me-1">Unknown</span>';
        return `<span class="badge bg-info me-1">${s.subjects.subject_name}</span>`;
      })
      .join("");

    const studentName = row.students?.users?.full_name || "-";
    const className = row.classes?.class_name || "-";
    const guardianPhone = row.students?.users?.phone || "-";
    const room = row.room_name || '-';

    tbody.innerHTML += `
      <tr>
        <td>${studentName}</td>
        <td>${className}</td>
        <td>${subjectLabels || '<span class="text-muted">—</span>'}</td>
        <td>${room}</td>
        <td>${row.enrollment_date}</td>
        <td>${guardianPhone}</td>
        <td>
          <span class="badge bg-${statusColor(row.status)}">${row.status}</span>
        </td>
        <td>
          <button class="btn btn-success btn-sm" onclick="updateStatus(${row.enrollment_id}, 'Approved')">Approve</button>
          <button class="btn btn-danger btn-sm" onclick="updateStatus(${row.enrollment_id}, 'Rejected')">Reject</button>
        </td>
      </tr>`;
  }

  document.getElementById("enrollmentPaginationInfo").textContent =
    `${filtered.length > 0 ? start + 1 : 0}–${Math.min(start + pageSize, filtered.length)} of ${filtered.length}`;

  document.getElementById("enrollmentPrevPage").disabled = page <= 1;
  document.getElementById("enrollmentNextPage").disabled = page >= totalPages;
}

function statusColor(status) {
  return {
    Pending: "warning",
    Approved: "primary",
    Enrolled: "success",
    Rejected: "danger"
  }[status] || "secondary";
}

// =====================
// UPDATE STATUS
// =====================
async function updateStatus(id, status) {
  await supabaseClient.from("enrollments")
    .update({ status })
    .eq("enrollment_id", id);

  loadStats();
  loadEnrollments();
}

// =====================
// DYNAMIC CLASS ENTRIES
// =====================
function classEntryTemplate(index) {
  return `
    <div class="class-entry card bg-light p-3 mb-2" data-index="${index}">
      <div class="row g-2 align-items-end px-0">
        <div class="col-md-2">
          <label class="form-label small">Class</label>
          <select class="form-select class-select" name="classId" onchange="filterSubjectsByClass(this)" required>
            <option value="">Select Class</option>
          </select>
        </div>
        <div class="col-md-3">
          <label class="form-label small">Section</label>
          <select class="form-select section-select" name="sectionId" onchange="autoFillRoomFromSection(this)" required>
            <option value="">Select Section</option>
          </select>
        </div>
        <div class="col-md-2">
          <label class="form-label small">Subjects</label>
          <select class="form-select subject-select" name="subjectIds" size="2" multiple>
          </select>
        </div>
        <div class="col-md-2">
          <label class="form-label small">Room</label>
          <select class="form-select room-select" name="roomId">
            <option value="">Select Room</option>
          </select>
        </div>
        <div class="col-md-2">
          <label class="form-label small">Fee ($)</label>
          <input class="form-control fee-input" type="number" min="0" step="0.01" placeholder="0.00"  oninput="updateTotalFee()">
        </div>
        <div class="col-md-1 d-flex align-items-end pb-1">
          <button class="btn btn-outline-danger btn-sm" type="button" onclick="removeClassEntry(this)" title="Remove">
            <i class="bi bi-x-lg"></i>
          </button>
        </div>
      </div>
      <div class="mt-1">
        <small class="subject-count text-muted">0 subjects selected</small>
      </div>
    </div>
  `;
}

function addClassEntry() {
  const container = document.getElementById("classEntries");
  const index = container.children.length;
  container.insertAdjacentHTML("beforeend", classEntryTemplate(index));
  const entry = container.lastElementChild;
  populateEntryDropdowns(entry);
}

function removeClassEntry(btn) {
  const entry = btn.closest(".class-entry");
  entry.remove();
  updateTotalFee();
}

function populateEntryDropdowns(entry) {
  const classSelect = entry.querySelector(".class-select");
  const sectionSelect = entry.querySelector(".section-select");
  const subjectSelect = entry.querySelector(".subject-select");
  const roomSelect = entry.querySelector(".room-select");

  // Populate classes
  classSelect.innerHTML = '<option value="">Select Class</option>';
  (window._classes || []).forEach(c =>
    classSelect.innerHTML += `<option value="${c.class_id}">${c.class_name}</option>`
  );

  // Leave section, subject, room empty until a class is selected
  sectionSelect.innerHTML = '<option value="">Select Section first</option>';
  subjectSelect.innerHTML = '';
  roomSelect.innerHTML = '<option value="">Select Section first</option>';
  const countEl = entry.querySelector(".subject-count");
  if (countEl) countEl.textContent = "Select a class to see subjects";
}

function populateAllSubjects(subjectSelect) {
  subjectSelect.innerHTML = '';
  (window._subjects || []).forEach(s =>
    subjectSelect.innerHTML += `<option value="${s.subject_id}" selected>${s.subject_name} (${s.subject_code})</option>`
  );
}

function populateRoomDropdown(roomSelect) {
  roomSelect.innerHTML = '<option value="">Select Room</option>';
  (window._rooms || []).forEach(r =>
    roomSelect.innerHTML += `<option value="${r.room_name}">${r.room_name}</option>`
  );
}

async function filterSubjectsByClass(classSelect) {
  const entry = classSelect.closest(".class-entry");
  const sectionSelect = entry.querySelector(".section-select");
  const subjectSelect = entry.querySelector(".subject-select");
  const roomSelect = entry.querySelector(".room-select");
  const subjectCount = entry.querySelector(".subject-count");
  const classId = classSelect.value;

  subjectSelect.innerHTML = "";
  sectionSelect.innerHTML = '<option value="">Select Section</option>';
  roomSelect.innerHTML = '<option value="">Select Section first</option>';

  if (!classId) {
    subjectCount.textContent = "Select a class to see subjects";
    return;
  }

  // Filter sections by class_id
  (window._sections || []).forEach(s => {
    if (String(s.class_id) === classId) {
      sectionSelect.innerHTML += `<option value="${s.section_id}">${s.section_name}</option>`;
    }
  });

  // Filter subjects via class_subjects
  const { data: classSubjects, error } = await supabaseClient
    .from("class_subjects")
    .select("subject_id")
    .eq("class_id", classId);

  if (error) {
    console.warn("class_subjects fetch failed:", error.message);
    subjectCount.textContent = "Error loading subjects for this class";
    return;
  }

  const allowedIds = new Set((classSubjects || []).map(cs => cs.subject_id));

  if (!allowedIds.size) {
    // Fallback: show all subjects if none are assigned to this class
    populateAllSubjects(subjectSelect);
    const allCount = (window._subjects || []).length;
    subjectCount.textContent = `${allCount} subjects available (no specific assignment for this class)`;
    return;
  }

  let count = 0;
  (window._subjects || []).forEach(s => {
    if (allowedIds.has(s.subject_id)) {
      const opt = document.createElement("option");
      opt.value = s.subject_id;
      opt.textContent = `${s.subject_name} (${s.subject_code})`;
      opt.selected = true;
      subjectSelect.appendChild(opt);
      count++;
    }
  });

  subjectCount.textContent = `${count} subjects selected`;
}

function autoFillRoomFromSection(sectionSelect) {
  const entry = sectionSelect.closest(".class-entry");
  const roomSelect = entry.querySelector(".room-select");
  const sectionId = sectionSelect.value;

  if (!sectionId) return;

  const section = (window._sections || []).find(s => String(s.section_id) === sectionId);
  if (section && section.room_name) {
    const options = roomSelect.options;
    for (let i = 0; i < options.length; i++) {
      if (options[i].text === section.room_name) {
        roomSelect.value = options[i].value;
        return;
      }
    }
    const opt = document.createElement("option");
    opt.value = section.room_name;
    opt.text = section.room_name;
    opt.selected = true;
    roomSelect.appendChild(opt);
  }
}

function updateTotalFee() {
  const inputs = document.querySelectorAll(".fee-input");
  let total = 0;
  inputs.forEach(inp => {
    total += parseFloat(inp.value) || 0;
  });
  document.getElementById("totalFeeDisplay").textContent = `$${total.toFixed(2)}`;
}

// =====================
// NEW ENROLLMENT
// =====================
async function submitEnrollment() {
  const studentName = document.getElementById("studentName");
  const guardianPhone = document.getElementById("guardianPhone");
  const yearEl = document.getElementById("academicYearId");
  const methodEl = document.getElementById("paymentMethod");
  const statusEl = document.getElementById("paymentStatus");
  const feeTypeEl = document.getElementById("feeTypeId");

  if (!studentName.value.trim() || !guardianPhone.value.trim() || !yearEl.value) {
    alert("Please fill all student information fields");
    return;
  }

  const entries = document.querySelectorAll(".class-entry");
  if (!entries.length) {
    alert("Add at least one class");
    return;
  }

  let valid = true;
  entries.forEach(e => {
    if (!e.querySelector(".class-select").value || !e.querySelector(".section-select").value) {
      valid = false;
    }
  });
  if (!valid) {
    alert("Complete all class assignments (class & section)");
    return;
  }

  // 1️⃣ Create USER
  const studentRoleId = await getStudentRoleId();
  const { data: user, error: userError } = await supabaseClient
    .from("users")
    .insert({
      full_name: studentName.value.trim(),
      phone: guardianPhone.value.trim(),
      role_id: studentRoleId,
      status: "Active"
    })
    .select()
    .single();

  if (userError) { alert("Error creating user"); return; }

  // 2️⃣ Create STUDENT
  const { data: student, error: studentError } = await supabaseClient
    .from("students")
    .insert({
      user_id: user.user_id,
      enrollment_date: new Date().toISOString().split("T")[0],
      status: "Studying"
    })
    .select()
    .single();

  if (studentError) { alert("Error creating student"); return; }

  // 3️⃣ Create ENROLLMENT(s) — one per class
  for (const entry of entries) {
    const classId = entry.querySelector(".class-select").value;
    const sectionId = entry.querySelector(".section-select").value;
    const subjectSelect = entry.querySelector(".subject-select");
    const room = entry.querySelector(".room-select").value;
    const fee = parseFloat(entry.querySelector(".fee-input").value) || 0;
    const selectedSubjects = Array.from(subjectSelect.selectedOptions).map(o => o.value);

    let enrollment, enrollError;
    try {
      const res = await supabaseClient
        .from("enrollments")
        .insert({
          student_id: student.student_id,
          class_id: classId,
          section_id: sectionId,
          room_name: room || null,
          academic_year_id: yearEl.value,
          enrollment_date: new Date().toISOString().split("T")[0],
          status: "Pending"
        })
        .select()
        .single();
      enrollment = res.data;
      enrollError = res.error;
    } catch (_) {
      // room_name column may not exist yet — retry without it
      const res = await supabaseClient
        .from("enrollments")
        .insert({
          student_id: student.student_id,
          class_id: classId,
          section_id: sectionId,
          academic_year_id: yearEl.value,
          enrollment_date: new Date().toISOString().split("T")[0],
          status: "Pending"
        })
        .select()
        .single();
      enrollment = res.data;
      enrollError = res.error;
    }

    if (enrollError) { alert("Error creating enrollment"); return; }

    console.log("Selected subjects for enrollment:", selectedSubjects, "class:", classId);

    // Save subjects for this enrollment
    if (selectedSubjects.length) {
      const { error: subjError } = await supabaseClient
        .from("enrollment_subjects")
        .insert(
          selectedSubjects.map(subject_id => ({
            enrollment_id: enrollment.enrollment_id,
            subject_id
          }))
        );

      if (subjError) {
        console.warn("Subjects not saved:", subjError.message);
        alert("Enrollment created but subjects could not be saved. Check that the 'enrollment_subjects' table exists.");
      }
    }

    // Save fee payment for this enrollment if fee > 0
    if (fee > 0 && feeTypeEl.value) {
      await supabaseClient
        .from("fee_payments")
        .insert({
          student_id: student.student_id,
          fee_type_id: feeTypeEl.value,
          amount_paid: fee,
          payment_date: new Date().toISOString().split("T")[0],
          payment_status: statusEl.value,
          payment_method: methodEl.value || null
        });
    }
  }

  alert("✅ Enrollment submitted successfully");
  location.reload();
}

async function loadDropdowns() {
  const yearEl = document.getElementById("academicYearId");
  const feeTypeEl = document.getElementById("feeTypeId");
  if (!yearEl) return;

  let rRes = null;
  try {
    rRes = await supabaseClient.from("rooms").select("room_id, room_name");
  } catch (_) { /* rooms table may not exist */ }

  // Load classes, sections, years, subjects, fee_types globally
  const [cRes, sRes, yRes, subRes, fRes] = await Promise.all([
    supabaseClient.from("classes").select("class_id, class_name"),
    supabaseClient.from("sections").select("section_id, section_name, room_name, class_id"),
    supabaseClient.from("academic_years").select("academic_year_id, year_name"),
    supabaseClient.from("subjects").select("subject_id, subject_name, subject_code"),
    supabaseClient.from("fee_types").select("fee_type_id, fee_name, amount")
  ]);

  window._classes = cRes.data || [];
  window._sections = sRes.data || [];
  window._subjects = subRes.data || [];

  if (rRes && rRes.data && rRes.data.length) {
    window._rooms = rRes.data;
  } else {
    const roomSet = new Set();
    window._rooms = [];
    (sRes.data || []).forEach(s => {
      if (s.room_name && !roomSet.has(s.room_name)) {
        roomSet.add(s.room_name);
        window._rooms.push({ room_id: s.room_name, room_name: s.room_name });
      }
    });
  }

  // Academic years
  (yRes.data || []).forEach(y =>
    yearEl.innerHTML += `<option value="${y.academic_year_id}">${y.year_name}</option>`
  );

  // Fee types
  if (feeTypeEl) {
    (fRes.data || []).forEach(f =>
      feeTypeEl.innerHTML += `<option value="${f.fee_type_id}">${f.fee_name} — $${f.amount}</option>`
    );
  }

  // Render first class entry
  const container = document.getElementById("classEntries");
  if (container) {
    container.innerHTML = classEntryTemplate(0);
    populateEntryDropdowns(container.firstElementChild);
  }
}


// staff enrollment finish

// staff fee collection start
//Fee Collection page
let selectedPaymentId = null;

// =====================
// LOAD FEE STATS
// =====================
async function loadFeeStats() {
  const { data } = await supabaseClient
    .from("fee_payments")
    .select("amount_paid, payment_status");

  let collected = 0;
  let pending = 0;
  let overdue = 0;

  (data || []).forEach(p => {
    if (p.payment_status === "Paid") collected += p.amount_paid;
    if (p.payment_status === "Pending") pending += p.amount_paid;
    if (p.payment_status === "Overdue") overdue += p.amount_paid;
  });

  document.getElementById("statCollected").innerText = `$${collected}`;
  document.getElementById("statPending").innerText = `$${pending}`;
  document.getElementById("statOverdue").innerText = `$${overdue}`;

  const rate = data.length
    ? Math.round((collected / (collected + pending + overdue)) * 100)
    : 0;

  document.getElementById("statRate").innerText = `${rate}%`;
}

// =====================
// LOAD UNPAID STUDENTS (FEE PAGE)
// =====================
async function loadFeeUnpaid() {
  try {
    const { data: allStudents } = await supabaseClient
      .from("students")
      .select(`
        student_id,
        users (full_name),
        enrollments (enrollment_id)
      `);

    const { data: paidPayments } = await supabaseClient
      .from("fee_payments")
      .select("student_id")
      .eq("payment_status", "Paid");

    const paidSet = new Set((paidPayments || []).map(p => p.student_id));
    const unpaid = (allStudents || []).filter(s =>
      s.enrollments?.length > 0 && !paidSet.has(s.student_id)
    );

    const tbody = document.getElementById("unpaidPaymentsFee");
    if (!tbody) return;
    tbody.innerHTML = "";

    if (!unpaid.length) {
      tbody.innerHTML = `<tr><td colspan="3" class="text-center text-muted">All students have paid</td></tr>`;
      return;
    }

    unpaid.forEach(s => {
      tbody.innerHTML += `
        <tr>
          <td>${s.users?.full_name || "-"}</td>
          <td><span class="badge bg-warning text-dark">Unpaid</span></td>
          <td>
            <button class="btn btn-success btn-sm" onclick="openPaymentForStudent(${s.student_id}, '${(s.users?.full_name || "").replace(/'/g, "\\'")}')">
              <i class="bi bi-cash"></i> Record Payment
            </button>
          </td>
        </tr>
      `;
    });
  } catch (e) {
    console.warn("loadFeeUnpaid error:", e.message);
  }
}

// =====================
// LOAD FEE TYPES FOR MODAL
// =====================
async function loadFeeTypesForModal() {
  const { data } = await supabaseClient.from("fee_types").select("fee_type_id, fee_name, amount");
  const sel = document.getElementById("paymentFeeType");
  if (!sel) return;
  sel.innerHTML = '<option value="">Select Fee Type</option>';
  (data || []).forEach(f => {
    sel.innerHTML += `<option value="${f.fee_type_id}" data-amount="${f.amount}">${f.fee_name} — $${f.amount}</option>`;
  });
}

// =====================
// LOAD TABLE
// =====================
async function loadPayments() {
  const filter = document.getElementById("paymentFilter")?.value || "";

  let query = supabaseClient
    .from("fee_payments")
    .select(`
      payment_id,
      payment_status,
      payment_date,
      payment_method,
      students (
        student_code,
        users (full_name)
      ),
      fee_types (fee_name, amount)
    `);

  if (filter === "Unpaid") query = query.in("payment_status", ["Pending", "Overdue"]);
  else if (filter) query = query.eq("payment_status", filter);

  const { data } = await query;

  const tbody = document.getElementById("paymentTable");
  tbody.innerHTML = "";

  if (!data || !data.length) {
    tbody.innerHTML = `<tr><td colspan="7" class="text-center text-muted">No payment records found</td></tr>`;
    return;
  }

  data.forEach(row => {
    tbody.innerHTML += `
      <tr>
        <td>${row.students?.users?.full_name || "-"}</td>
        <td>${row.fee_types?.fee_name || "-"}</td>
        <td>$${row.fee_types?.amount || 0}</td>
        <td>${row.payment_date || "-"}</td>
        <td>
          <span class="badge bg-${paymentStatusColor(row.payment_status)}">
            ${row.payment_status}
          </span>
        </td>
        <td>
          ${row.payment_status === "Paid"
            ? `Paid ${row.payment_date} (${row.payment_method})`
            : "Not paid"}
        </td>
        <td>
          ${row.payment_status !== "Paid"
            ? `<button class="btn btn-success btn-sm" onclick="openPayment(${row.payment_id})">Record Payment</button>`
            : `<button class="btn btn-outline-secondary btn-sm">Send Reminder</button>`}
        </td>
      </tr>
    `;
  });
}

function paymentStatusColor(status) {
  return {
    Paid: "success",
    Pending: "warning",
    Overdue: "danger"
  }[status] || "secondary";
}

// =====================
// RECORD PAYMENT
// =====================
function openPayment(id) {
  document.getElementById("paymentModalTitle").textContent = "Record Payment";
  document.getElementById("paymentId").value = id;
  document.getElementById("paymentStudentId").value = "";
  document.getElementById("paymentStudentName").value = "";
  document.getElementById("paymentAmount").value = "";
  document.getElementById("paymentFeeType").value = "";
  new bootstrap.Modal(document.getElementById("recordPaymentModal")).show();
}

function openPaymentForStudent(studentId, studentName) {
  document.getElementById("paymentModalTitle").textContent = "Record Payment — " + studentName;
  document.getElementById("paymentId").value = "";
  document.getElementById("paymentStudentId").value = studentId;
  document.getElementById("paymentStudentName").value = studentName;
  document.getElementById("paymentAmount").value = "";
  // Auto-fill amount from selected fee type
  const feeTypeSel = document.getElementById("paymentFeeType");
  if (feeTypeSel) feeTypeSel.value = "";
  new bootstrap.Modal(document.getElementById("recordPaymentModal")).show();
}

async function confirmPayment() {
  const method = document.getElementById("paymentMethod").value;
  const paymentId = document.getElementById("paymentId").value;
  const studentId = document.getElementById("paymentStudentId").value;
  const amount = parseFloat(document.getElementById("paymentAmount").value) || 0;
  const feeTypeId = document.getElementById("paymentFeeType").value;

  if (!method) { alert("Select a payment method"); return; }

  if (paymentId) {
    // UPDATE existing fee_payment to Paid
    await supabaseClient
      .from("fee_payments")
      .update({
        payment_status: "Paid",
        payment_date: new Date().toISOString().split("T")[0],
        payment_method: method
      })
      .eq("payment_id", paymentId);
  } else if (studentId) {
    // CREATE new fee_payment for unpaid student
    if (!feeTypeId) { alert("Select a fee type"); return; }
    if (!amount) { alert("Enter the payment amount"); return; }

    await supabaseClient
      .from("fee_payments")
      .insert({
        student_id: studentId,
        fee_type_id: feeTypeId,
        amount_paid: amount,
        payment_status: "Paid",
        payment_date: new Date().toISOString().split("T")[0],
        payment_method: method
      });
  }

  bootstrap.Modal.getInstance(document.getElementById("recordPaymentModal")).hide();
  location.reload();
}

// =====================
// UNPAID PAYMENTS (DASHBOARD)
// =====================
async function loadUnpaidPayments() {
  try {
    // Get all students with enrollments
    const { data: allStudents, error: sErr } = await supabaseClient
      .from("students")
      .select(`
        student_id,
        users (full_name),
        enrollments (enrollment_id)
      `);

    if (sErr) { console.warn("Students query error:", sErr.message); return; }

    // Get all paid fee_payments
    const { data: paidPayments, error: pErr } = await supabaseClient
      .from("fee_payments")
      .select("student_id")
      .eq("payment_status", "Paid");

    if (pErr) { console.warn("Payments query error:", pErr.message); return; }

    const paidSet = new Set((paidPayments || []).map(p => p.student_id));

    const unpaid = (allStudents || []).filter(s =>
      s.enrollments?.length > 0 && !paidSet.has(s.student_id)
    );

    console.log("Unpaid students:", unpaid.length, unpaid.map(s => s.users?.full_name));

    const tbody = document.getElementById("unpaidPayments");
    tbody.innerHTML = "";

    if (!unpaid.length) {
      tbody.innerHTML = `<tr><td colspan="5" class="text-center text-muted">All payments are up to date</td></tr>`;
      return;
    }

    unpaid.forEach(s => {
      tbody.innerHTML += `
        <tr>
          <td>${s.users?.full_name || "-"}</td>
          <td>—</td>
          <td>—</td>
          <td><span class="badge bg-warning text-dark">Unpaid</span></td>
          <td>
            <button class="btn btn-success btn-sm" onclick="location.href='fee_collection.html'">
              Record Payment
            </button>
          </td>
        </tr>
      `;
    });
  } catch (e) {
    console.warn("loadUnpaidPayments error:", e.message);
  }
}

// Announcement page

function formatDateTime(dateStr) {
  const d = new Date(dateStr);
  return d.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  });
}

// staff fee collection finish

// staff announcements start
// =====================
// LOAD ANNOUNCEMENTS
// =====================
let staffRoleMap = null;

async function getStaffRoleMap() {
  if (staffRoleMap) return staffRoleMap;
  const { data } = await supabaseClient.from('roles').select('role_id, role_name');
  staffRoleMap = {};
  if (data) data.forEach(r => staffRoleMap[r.role_id] = r.role_name);
  return staffRoleMap;
}

async function loadAnnouncements() {
  const search = document.getElementById("searchInput").value.toLowerCase();
  const status = document.getElementById("statusFilter").value;
  const roles = await getStaffRoleMap();

  const { data, error } = await supabaseClient
  .from("announcements")
  .select(`
    announcement_id,
    title,
    message,
    target_role,
    created_at,
    users (
      full_name,
      role_id
    )
  `)
  .order("created_at", { ascending: false });


  if (error) {
    console.error("Load announcements error:", error.message);
    return;
  }

  data.forEach(a => {
    if (a.users) {
      a.users.role_name = roles[a.users.role_id] || '';
    }
  });

  window._announcementsCache = data;

  let filtered = data;

  if (search) {
    filtered = filtered.filter(a =>
      a.title.toLowerCase().includes(search) ||
      a.message.toLowerCase().includes(search)
    );
  }

  renderStats(data);
  renderList(filtered);
}

// =====================
// RENDER STATS
// =====================
function renderStats(data) {
  document.getElementById("statTotal").innerText = data.length;
  document.getElementById("statPublished").innerText = data.length;
  document.getElementById("statScheduled").innerText = 0;
  document.getElementById("statViews").innerText = 0;
}

// =====================
// RENDER LIST
// =====================
function renderList(list) {
  const container = document.getElementById("announcementList");
  container.innerHTML = "";

  if (!list.length) {
    container.innerHTML =
      `<div class="text-center text-muted">No announcements found</div>`;
    return;
  }

  list.forEach(a => {
    const roleColors = {
      staff: { border: "#3b82f6", bg: "#eff6ff", badge: "primary" },
      admin: { border: "#1e293b", bg: "#f1f5f9", badge: "dark" },
      teacher: { border: "#10b981", bg: "#ecfdf5", badge: "success" },
      parent: { border: "#f59e0b", bg: "#fffbeb", badge: "warning" },
      student: { border: "#8b5cf6", bg: "#f5f3ff", badge: "info" }
    };
    const rc = roleColors[a.target_role] || { border: "#64748b", bg: "#f8fafc", badge: "secondary" };

    container.innerHTML += `
      <div class="card mb-3 announcement-card" style="border-left: 4px solid ${rc.border}; background: ${rc.bg}; transition: transform 0.15s, box-shadow 0.15s;">
        <div class="card-body">
          <div class="d-flex justify-content-between align-items-start mb-2">
            <h5 class="mb-0">${a.title}</h5>
            <span class="badge bg-${rc.badge}">${a.target_role || "all"}</span>
          </div>
          <p class="text-muted mb-2">${a.message}</p>
          <div class="d-flex justify-content-between align-items-center">
            <small class="text-muted">
              <i class="bi bi-person"></i> ${a.users?.full_name || "Unknown"}
              <i class="bi bi-clock ms-2"></i> ${formatDateTime(a.created_at)}
            </small>
            <div class="d-flex gap-2">
              <button class="btn btn-outline-primary btn-sm" onclick="openEditAnnouncement(${a.announcement_id})">
                <i class="bi bi-pencil"></i> Edit
              </button>
              <button class="btn btn-outline-danger btn-sm" onclick="deleteAnnouncement(${a.announcement_id})">
                <i class="bi bi-trash"></i> Delete
              </button>
            </div>
          </div>
        </div>
      </div>
    `;
  });
}

// =====================
// CREATE ANNOUNCEMENT (FIXED ✅)
// =====================
async function createAnnouncement() {
  const title = annTitle.value.trim();
  const message = annMessage.value.trim();
  const target = annTarget.value;

  if (!title || !message) {
    alert("Please fill all fields");
    return;
  }

  const user = JSON.parse(sessionStorage.getItem("user"));
  if (!user || !user.user_id) {
    alert("Session expired. Please login again.");
    return;
  }

  let query;

  if (editingAnnouncementId) {
    // ✅ UPDATE (EDIT)
    query = supabaseClient
      .from("announcements")
      .update({
        title,
        message,
        target_role: target
      })
      .eq("announcement_id", editingAnnouncementId);
  } else {
    // ✅ INSERT (NEW)
    query = supabaseClient
      .from("announcements")
      .insert({
        title,
        message,
        target_role: target,
        created_by: user.user_id,
        created_at: new Date().toISOString()
      });
  }

  const { error } = await query;

  if (error) {
    alert(error.message);
    return;
  }

  // reset
  editingAnnouncementId = null;
  annTitle.value = "";
  annMessage.value = "";

  document.querySelector("#newAnnouncementModal .modal-title").innerText =
    "New Announcement";

  bootstrap.Modal.getInstance(
    document.getElementById("newAnnouncementModal")
  ).hide();

  loadAnnouncements();
}

// =====================
// DELETE
// =====================
async function deleteAnnouncement(id) {
  if (!confirm("Delete this announcement?")) return;

  await supabaseClient
    .from("announcements")
    .delete()
    .eq("announcement_id", id);

  loadAnnouncements();
}
function openEditAnnouncement(id) {
  editingAnnouncementId = id;

  const ann = window._announcementsCache.find(a => a.announcement_id === id);
  if (!ann) return;

  annTitle.value = ann.title;
  annMessage.value = ann.message;
  annTarget.value = ann.target_role;

  document.querySelector("#newAnnouncementModal .modal-title").innerText =
    "Edit Announcement";

  new bootstrap.Modal(
    document.getElementById("newAnnouncementModal")
  ).show();
}

// staff announcements finish

// staff students start
// =====================
// STUDENTS PAGE (read-only for staff)
// =====================
async function loadStudentStats() {
  const { data } = await supabaseClient
    .from("students")
    .select("status");

  if (!data) return;
  document.getElementById("statTotal").innerText = data.length;
  document.getElementById("statStudying").innerText = data.filter(s => s.status === "Studying").length;
  document.getElementById("statGraduated").innerText = data.filter(s => s.status === "Graduated").length;
  document.getElementById("statInactive").innerText = data.filter(s => s.status === "Inactive").length;
}

async function loadStudents() {
  try {
    const searchTerm = (document.getElementById("searchInput")?.value || "").toLowerCase();
    const statusFilter = document.getElementById("statusFilter")?.value || "";

    let { data: students, error } = await supabaseClient
      .from("students")
      .select(`
        student_id, status, user_id,
        users (full_name, email, phone),
        enrollments (
          enrollment_id,
          class_id,
          classes (class_name),
          enrollment_subjects (subject_id)
        )
      `);

    if (error) throw error;

    if (statusFilter) {
      students = students.filter(s => s.status === statusFilter);
    }
    if (searchTerm) {
      students = students.filter(s =>
        (s.users?.full_name || "").toLowerCase().includes(searchTerm) ||
        (s.users?.email || "").toLowerCase().includes(searchTerm)
      );
    }

    const tbody = document.getElementById("studentsTableBody");
    tbody.innerHTML = "";

    if (!students.length) {
      tbody.innerHTML = '<tr><td colspan="8" class="text-center text-muted">No students found</td></tr>';
      return;
    }

    students.forEach(s => {
      const classes = (s.enrollments || []).map(e => e.classes?.class_name).filter(Boolean);
      const classBadges = classes.length
        ? classes.map(c => `<span class="badge bg-light text-dark me-1">${c}</span>`).join("")
        : '<span class="text-muted">—</span>';

      // Count total unique subjects across all enrollments
      const subjectIds = new Set();
      (s.enrollments || []).forEach(e => {
        (e.enrollment_subjects || []).forEach(es => {
          if (es.subject_id) subjectIds.add(es.subject_id);
        });
      });

      tbody.innerHTML += `
        <tr>
          <td>${s.users?.full_name || "-"}</td>
          <td>${s.users?.email || "-"}</td>
          <td>${s.users?.phone || "-"}</td>
          <td>STU-${String(s.student_id).padStart(4, "0")}</td>
          <td>${classBadges}</td>
          <td class="text-center">${subjectIds.size || 0}</td>
          <td><span class="badge bg-${s.status === "Studying" ? "success" : s.status === "Graduated" ? "primary" : "danger"}">${s.status}</span></td>
          <td>
            <button class="btn btn-sm btn-outline-primary me-1" onclick="openEditStudent(${s.student_id}, ${s.user_id})"><i class="bi bi-pencil"></i></button>
            <button class="btn btn-sm btn-outline-danger" onclick="openDeleteStudent(${s.student_id}, ${s.user_id})"><i class="bi bi-trash"></i></button>
          </td>
        </tr>
      `;
    });

    // Attach search/filter listeners
    const searchInput = document.getElementById("searchInput");
    const statusFilterEl = document.getElementById("statusFilter");
    if (searchInput) {
      let timer;
      searchInput.addEventListener("input", () => {
        clearTimeout(timer);
        timer = setTimeout(loadStudents, 300);
      });
    }
    if (statusFilterEl) {
      statusFilterEl.addEventListener("change", loadStudents);
    }
  } catch (error) {
    console.error("Error loading students:", error);
  }
}

function openAddStudent() {
  document.getElementById("studentModalTitle").textContent = "Add Student";
  document.getElementById("editStudentId").value = "";
  document.getElementById("editUserId").value = "";
  document.getElementById("editName").value = "";
  document.getElementById("editEmail").value = "";
  document.getElementById("editPhone").value = "";
  document.getElementById("editStatus").value = "Studying";
  document.getElementById("statusFieldGroup").style.display = "none";
  new bootstrap.Modal(document.getElementById("studentModal")).show();
}

function openEditStudent(studentId, userId) {
  document.getElementById("studentModalTitle").textContent = "Edit Student";
  document.getElementById("editStudentId").value = studentId;
  document.getElementById("editUserId").value = userId;
  document.getElementById("statusFieldGroup").style.display = "block";

  supabaseClient
    .from("students")
    .select(`
      student_id, status, user_id,
      users (user_id, full_name, email, phone)
    `)
    .eq("student_id", studentId)
    .single()
    .then(({ data, error }) => {
      if (error || !data) return;
      document.getElementById("editName").value = data.users?.full_name || "";
      document.getElementById("editEmail").value = data.users?.email || "";
      document.getElementById("editPhone").value = data.users?.phone || "";
      document.getElementById("editStatus").value = data.status || "Studying";
      new bootstrap.Modal(document.getElementById("studentModal")).show();
    });
}

async function saveStudent() {
  const studentId = document.getElementById("editStudentId").value;
  const userId = document.getElementById("editUserId").value;
  const name = document.getElementById("editName").value.trim();
  const email = document.getElementById("editEmail").value.trim();
  const phone = document.getElementById("editPhone").value.trim();
  const status = document.getElementById("editStatus").value;

  if (!name || !email) {
    alert("Name and email are required");
    return;
  }

  if (studentId) {
    // EDIT existing student
    const { error: userError } = await supabaseClient
      .from("users")
      .update({ full_name: name, email, phone })
      .eq("user_id", userId);

    if (userError) { alert("Error updating user: " + userError.message); return; }

    const { error: studentError } = await supabaseClient
      .from("students")
      .update({ status })
      .eq("student_id", studentId);

    if (studentError) { alert("Error updating student: " + studentError.message); return; }

    alert("Student updated successfully");
  } else {
    // ADD new student
    const studentRoleId = await getStudentRoleId();
    const { data: user, error: userError } = await supabaseClient
      .from("users")
      .insert({ full_name: name, email, phone, role_id: studentRoleId, status: "Active" })
      .select()
      .single();

    if (userError) { alert("Error creating user: " + userError.message); return; }

    const { error: studentError } = await supabaseClient
      .from("students")
      .insert({ user_id: user.user_id, status: "Studying", enrollment_date: new Date().toISOString().split("T")[0] });

    if (studentError) { alert("Error creating student: " + studentError.message); return; }

    alert("Student added successfully");
  }

  bootstrap.Modal.getInstance(document.getElementById("studentModal")).hide();
  loadStudents();
}

let deleteTargetUserId = null;

function openDeleteStudent(studentId, userId) {
  deleteTargetUserId = userId;
  new bootstrap.Modal(document.getElementById("deleteModal")).show();
}

async function confirmDeleteStudent() {
  if (!deleteTargetUserId) return;
  const uid = deleteTargetUserId;

  const { data: students } = await supabaseClient
    .from("students")
    .select("student_id")
    .eq("user_id", uid);

  const studentId = (students && students.length) ? students[0].student_id : null;

  if (studentId) {
    const { data: enrollments } = await supabaseClient
      .from("enrollments")
      .select("enrollment_id")
      .eq("student_id", studentId);

    if (enrollments && enrollments.length) {
      const eids = enrollments.map(e => e.enrollment_id);
      await supabaseClient.from("enrollment_subjects").delete().in("enrollment_id", eids);
      await supabaseClient.from("enrollments").delete().eq("student_id", studentId);
    }

    await Promise.all([
      supabaseClient.from("fee_payments").delete().eq("student_id", studentId),
      supabaseClient.from("attendance").delete().eq("student_id", studentId),
      supabaseClient.from("exam_results").delete().eq("student_id", studentId),
      supabaseClient.from("student_parents").delete().eq("student_id", studentId)
    ]);

    await supabaseClient.from("students").delete().eq("student_id", studentId);
  }

  await Promise.all([
    supabaseClient.from("teachers").delete().eq("user_id", uid),
    supabaseClient.from("parents").delete().eq("user_id", uid),
    supabaseClient.from("announcements").delete().eq("created_by", uid),
    supabaseClient.from("system_logs").delete().eq("user_id", uid)
  ]);

  await supabaseClient.from("users").delete().eq("user_id", uid);

  bootstrap.Modal.getInstance(document.getElementById("deleteModal")).hide();
  loadStudents();
  alert("Student deleted successfully");
}

// staff students finish

// staff parents start
// ===================== PARENTS PAGE =====================
let _staffAllParents = [];
let _staffEditingParentUserId = null;

async function loadParentsPage() {
    const { data: parentsUsers, error } = await supabaseClient
        .from("parents")
        .select(`
            parent_id,
            user_id,
            occupation,
            relationship,
            users (user_id, full_name, email, phone)
        `);

    if (error) { console.error(error); return; }

    const { data: links } = await supabaseClient
        .from("student_parents")
        .select("parent_id, student_id");

    const linkCountMap = {};
    (links || []).forEach(l => {
        linkCountMap[l.parent_id] = (linkCountMap[l.parent_id] || 0) + 1;
    });

    _staffAllParents = (parentsUsers || []).map(p => ({
        parent_id: p.parent_id,
        user_id: p.user_id,
        full_name: p.users?.full_name || "Unknown",
        email: p.users?.email || "",
        phone: p.users?.phone || "",
        occupation: p.occupation || "",
        relationship: p.relationship || "",
        childCount: linkCountMap[p.parent_id] || 0
    }));

    renderStaffParentsTable(_staffAllParents);

    document.getElementById("searchInput").addEventListener("input", function () {
        const q = this.value.toLowerCase();
        const filtered = _staffAllParents.filter(p =>
            p.full_name.toLowerCase().includes(q) || p.email.toLowerCase().includes(q)
        );
        renderStaffParentsTable(filtered);
    });
}

function renderStaffParentsTable(parents) {
    const tbody = document.getElementById("parentsTableBody");
    if (!parents.length) {
        tbody.innerHTML = `<tr><td colspan="5" class="text-center text-muted">No parents found.</td></tr>`;
        return;
    }
    tbody.innerHTML = parents.map(p => `
        <tr>
            <td><span class="fw-medium">${p.full_name}</span></td>
            <td>${p.email}</td>
            <td>${p.phone || "—"}</td>
            <td><span class="badge bg-info">${p.childCount} child${p.childCount !== 1 ? "ren" : ""}</span></td>
            <td>
                <div class="d-flex gap-1">
                    <button class="btn btn-sm btn-outline-primary" onclick="viewStaffParentChildren(${p.parent_id}, '${p.full_name.replace(/'/g, "\\'")}')" title="View Children">
                        <i class="bi bi-eye"></i>
                    </button>
                    <button class="btn btn-sm btn-outline-warning" onclick='staffEditParent(${JSON.stringify(p).replace(/'/g, "&#39;")})' title="Edit">
                        <i class="bi bi-pencil"></i>
                    </button>
                    <button class="btn btn-sm btn-outline-danger" onclick="staffDeleteParent(${p.parent_id}, ${p.user_id})" title="Delete">
                        <i class="bi bi-trash"></i>
                    </button>
                </div>
            </td>
        </tr>
    `).join("");
}

async function viewStaffParentChildren(parentId, parentName) {
    document.getElementById("parentNameTitle").textContent = parentName;

    const { data: links } = await supabaseClient
        .from("student_parents")
        .select("student_id")
        .eq("parent_id", parentId);

    if (!links || !links.length) {
        document.getElementById("linkedChildrenList").innerHTML = '<p class="text-muted small mb-0">No children linked to this parent.</p>';
        new bootstrap.Modal(document.getElementById("linkChildrenModal")).show();
        return;
    }

    const { data: students } = await supabaseClient
        .from("students")
        .select("student_id, user_id")
        .in("student_id", links.map(l => l.student_id));

    const studentIds = (students || []).map(s => s.user_id);
    const { data: studentUsers } = studentIds.length
        ? await supabaseClient.from("users").select("user_id, full_name").in("user_id", studentIds)
        : { data: [] };

    const userMap = {};
    (studentUsers || []).forEach(u => userMap[u.user_id] = u.full_name);

    const html = (students || []).map(s => {
        const name = userMap[s.user_id] || `Student #${s.student_id}`;
        return `<div class="d-flex justify-content-between align-items-center mb-2 p-2 bg-light rounded">
            <span>${name}</span>
        </div>`;
    }).join("");

    document.getElementById("linkedChildrenList").innerHTML = html;
    new bootstrap.Modal(document.getElementById("linkChildrenModal")).show();
}

function openAddParentModal() {
    _staffEditingParentUserId = null;
    document.getElementById("addParentForm").reset();
    document.getElementById("parentPassword").value = "default123";
    document.querySelector("#addParentModal .modal-title").textContent = "Add New Parent";
    document.querySelector("#addParentModal .btn-primary").textContent = "Add Parent";
    new bootstrap.Modal(document.getElementById("addParentModal")).show();
}

function staffEditParent(p) {
    _staffEditingParentUserId = p.user_id;
    document.querySelector("#addParentModal .modal-title").textContent = "Edit Parent";
    document.querySelector("#addParentModal .btn-primary").textContent = "Save Changes";
    document.getElementById("parentFullName").value = p.full_name;
    document.getElementById("parentEmail").value = p.email;
    document.getElementById("parentPhone").value = p.phone;
    document.getElementById("parentOccupation").value = p.occupation || "";
    document.getElementById("parentRelationship").value = p.relationship || "";
    document.getElementById("parentPassword").value = "";
    new bootstrap.Modal(document.getElementById("addParentModal")).show();
}

async function saveNewParent() {
    const fullName = document.getElementById("parentFullName").value.trim();
    const email = document.getElementById("parentEmail").value.trim();
    const phone = document.getElementById("parentPhone").value.trim();
    const password = document.getElementById("parentPassword").value.trim();
    const occupation = document.getElementById("parentOccupation").value.trim();
    const relationship = document.getElementById("parentRelationship").value;

    if (!fullName || !email) {
        alert("Please enter full name and email.");
        return;
    }

    const username = email.split("@")[0];

    const { data: parentRole } = await supabaseClient
        .from("roles")
        .select("role_id")
        .ilike("role_name", "parent")
        .single();
    const parentRoleId = parentRole?.role_id || 5;

    if (_staffEditingParentUserId) {
        const userPayload = {
            full_name: fullName,
            email: email,
            phone: phone,
            username: username
        };
        if (password) userPayload.password = password;

        const { error: userError } = await supabaseClient
            .from("users")
            .update(userPayload)
            .eq("user_id", _staffEditingParentUserId);

        if (userError) { alert("Error updating user: " + userError.message); return; }

        const { error: parentError } = await supabaseClient
            .from("parents")
            .update({ occupation: occupation || null, relationship: relationship || null })
            .eq("user_id", _staffEditingParentUserId);

        if (parentError) { alert("Error updating parent: " + parentError.message); return; }

        _staffEditingParentUserId = null;
        bootstrap.Modal.getInstance(document.getElementById("addParentModal")).hide();
        await loadParentsPage();
        alert("Parent updated successfully!");
    } else {
        const { data: newUser, error: userError } = await supabaseClient
            .from("users")
            .insert([{
                full_name: fullName,
                email: email,
                phone: phone,
                username: username,
                password: password || "default123",
                role_id: parentRoleId,
                status: "Active",
                created_at: new Date().toISOString()
            }])
            .select()
            .single();

        if (userError) { alert("Error creating user: " + userError.message); return; }

        const { error: parentError } = await supabaseClient
            .from("parents")
            .insert([{
                user_id: newUser.user_id,
                occupation: occupation || null,
                relationship: relationship || null
            }]);

        if (parentError) {
            alert("Parent record created but error linking: " + parentError.message);
            return;
        }

        bootstrap.Modal.getInstance(document.getElementById("addParentModal")).hide();
        await loadParentsPage();
        alert("Parent added successfully!");
    }
}

async function staffDeleteParent(parentId, userId) {
    if (!confirm("Delete this parent and their user account? This cannot be undone.")) return;

    await supabaseClient.from("student_parents").delete().eq("parent_id", parentId);
    await supabaseClient.from("parents").delete().eq("parent_id", parentId);
    await supabaseClient.from("users").delete().eq("user_id", userId);

    await loadParentsPage();
}
// staff parents finish