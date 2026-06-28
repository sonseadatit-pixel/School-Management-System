
let editingUserId = null;
let editingClassId = null;
const role = (sessionStorage.getItem("userRole") || "").toLowerCase();
const financialState = {
    activeRange: '6m',
    startDate: '',
    endDate: '',
    payments: [],
    chartInstances: {
        revenueExpenses: null,
        revenueByType: null,
        revenueTrend: null,
    },
};

if (!role || role !== "admin") {
    alert("Access Denied!");
    window.location.href = "../login/login.html";
} else {
    const currentPage = window.location.pathname;
    if (currentPage.includes('user_management')) {
        initializeUserManagement();
    } else if (currentPage.includes('academic_setting')) {
        initializeAcademicSettings();
    } else if (currentPage.includes('financial_reports')) {
        initializeFinancialReports();
    } else if (currentPage.includes('attendance')) {
        initializeAttendance();
    } else if (currentPage.includes('exam_management')) {
        initializeExamPage();
    } else if (currentPage.includes('announcemnts')) {
        // announcements — handled inline
    } else if (currentPage.includes('students')) {
        initializeStudentsPage();
    } else if (currentPage.includes('parents')) {
        initializeParentsPage();
    } else if (currentPage.includes('system_logs')) {
        // system logs — handled inline
    } else {
        initializeDashboard();
    }
}
// admin dashboard start


async function initializeDashboard() {
    if (!window.supabaseClient) {
        console.error("Supabase client not found. Make sure ../login/supabase.js is loaded before admindsb.js.");
        return;
    }

    attachRefreshHandler();
    await Promise.all([fetchDashboardStats(), fetchSystemActivity()]);
}

function attachRefreshHandler() {
    const refreshButton = document.querySelector('.system-activity .btn-outline-secondary');
    if (!refreshButton) return;

    refreshButton.addEventListener('click', async () => {
        refreshButton.disabled = true;
        refreshButton.innerHTML = '<i class="bi bi-arrow-clockwise"></i> Refreshing...';
        await Promise.all([fetchDashboardStats(), fetchSystemActivity()]);
        refreshButton.innerHTML = '<i class="bi bi-arrow-clockwise"></i> Refresh';
        refreshButton.disabled = false;
    });
}

function formatCurrency(value) {
    return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: 'USD',
        maximumFractionDigits: 0,
    }).format(value);
}

async function fetchDashboardStats() {
    try {
        const today = new Date();
        const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1).toISOString().slice(0, 10);
        const endOfMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).toISOString().slice(0, 10);

        const [studentCountRes, teacherCountRes, revenueRes, pendingPaymentRes] = await Promise.all([
            window.supabaseClient.from('students').select('student_id', { count: 'exact', head: true }),
            window.supabaseClient.from('teachers').select('teacher_id', { count: 'exact', head: true }),
            window.supabaseClient
                .from('fee_payments')
                .select('amount_paid')
                .eq('payment_status', 'Paid')
                .gte('payment_date', startOfMonth)
                .lte('payment_date', endOfMonth),
            window.supabaseClient
                .from('fee_payments')
                .select('payment_id', { count: 'exact', head: true })
                .not('payment_status', 'eq', 'Paid'),
        ]);

        if (studentCountRes.error) throw studentCountRes.error;
        if (teacherCountRes.error) throw teacherCountRes.error;
        if (revenueRes.error) throw revenueRes.error;
        if (pendingPaymentRes.error) throw pendingPaymentRes.error;

        const totalStudents = studentCountRes.count || 0;
        const totalTeachers = teacherCountRes.count || 0;
        const pendingPayments = pendingPaymentRes.count || 0;

        const revenueThisMonth = (revenueRes.data || [])
            .reduce((total, row) => total + Number(row.amount_paid || 0), 0);

        document.getElementById('stat-students').textContent = totalStudents;
        document.getElementById('stat-teachers').textContent = totalTeachers;
        document.getElementById('stat-revenue').textContent = formatCurrency(revenueThisMonth);
        document.getElementById('stat-fees').textContent = pendingPayments;
    } catch (error) {
        console.error('Failed to load dashboard stats:', error);
    }
}

async function fetchSystemActivity() {
    const emptyEl = document.getElementById('activityEmpty');
    const listEl = document.getElementById('activityList');
    const bodyEl = document.getElementById('activityBody');
    const errorEl = document.getElementById('activityError');

    if (!emptyEl || !listEl || !bodyEl || !errorEl) return;

     errorEl.classList.add('d-none');

    try {
        const { data, error } = await window.supabaseClient
            .from('system_logs')
            .select('id, severity, timestamp, user_email, action, category')
            .order('timestamp', { ascending: false })
            .limit(5);

        if (error) {
             errorEl.textContent = error.message || 'Failed to load system activity (permission denied).';
            errorEl.classList.remove('d-none');
            emptyEl.classList.remove('d-none');
            listEl.classList.add('d-none');
            bodyEl.innerHTML = '';
            return;
        }

        if (!data || data.length === 0) {
            emptyEl.classList.remove('d-none');
            listEl.classList.add('d-none');
            bodyEl.innerHTML = '';
            return;
        }

        emptyEl.classList.add('d-none');
        listEl.classList.remove('d-none');
        bodyEl.innerHTML = data
            .map((log) => {
                const date = log.timestamp ? new Date(log.timestamp).toLocaleString() : 'Unknown';
                const severity = log.severity || 'Info';
                const badgeClass = severity.toLowerCase() === 'error' ? 'danger' : severity.toLowerCase() === 'warning' ? 'warning text-dark' : 'secondary';
                return `
                    <tr>
                        <td class="align-middle text-nowrap">${date}</td>
                        <td class="align-middle">${log.user_email || 'Unknown'}</td>
                        <td class="align-middle">${log.action || 'No action'}</td>
                        <td class="align-middle">${log.category || '-'}</td>
                        <td class="align-middle"><span class="badge bg-${badgeClass}">${severity}</span></td>
                    </tr>`;
            })
            .join('');
    } catch (error) {
        console.error('Failed to load system activity:', error);
        errorEl.textContent = error.message || 'Failed to load system activity.';
        errorEl.classList.remove('d-none');
        emptyEl.classList.remove('d-none');
        listEl.classList.add('d-none');
        bodyEl.innerHTML = '';
    }
}

async function initializeUserManagement() {
    if (!window.supabaseClient) {
        console.error("Supabase client not found. Make sure ../login/supabase.js is loaded.");
        return;
    }

    await Promise.all([fetchUserManagementStats(), fetchAndRenderUsers()]);
    await populateRoleFilter();
    attachUserManagementEventListeners();
}

async function initializeFinancialReports() {
    if (!window.supabaseClient) {
        console.error("Supabase client not found. Make sure ../login/supabase.js is loaded before admindsb.js.");
        return;
    }

    setFinancialDateRange(financialState.activeRange);
    attachFinancialReportListeners();
    await refreshFinancialReport();
}

const attendanceState = {
    classes: [],
    subjects: [],
    students: [],
    records: [],
    filter: 'all',
    page: 1,
    pageSize: 20,
};

// admin attendance start
async function initializeAttendance() {
    if (!window.supabaseClient) {
        console.error("Supabase client not found.");
        return;
    }
    await Promise.all([loadAttendanceClasses(), loadAttendanceSubjects(), loadAttendanceRecords()]);
    attachAttendanceListeners();
}

function getLoggedInUser() {
    try { return JSON.parse(sessionStorage.getItem('user') || '{}'); } catch (e) { return {}; }
}

async function loadAttendanceClasses() {
    try {
        const { data, error } = await window.supabaseClient.from('classes').select('class_id, class_name').order('class_name');
        if (error) throw error;
        attendanceState.classes = data || [];
        const sel = document.getElementById('attendanceClassSelect');
        if (!sel) return;
        sel.innerHTML = '<option value="">Select class</option>' +
            attendanceState.classes.map(c => `<option value="${c.class_id}">${escapeHtml(c.class_name)}</option>`).join('');
    } catch (error) {
        console.error('Error loading classes:', error);
    }
}

async function loadAttendanceSubjects() {
    try {
        const { data, error } = await window.supabaseClient.from('subjects').select('subject_id, subject_name').order('subject_name');
        if (error) throw error;
        attendanceState.subjects = data || [];
        const sel = document.getElementById('attendanceSubjectSelect');
        if (!sel) return;
        sel.innerHTML = '<option value="">Select subject</option>' +
            attendanceState.subjects.map(s => `<option value="${s.subject_id}">${escapeHtml(s.subject_name)}</option>`).join('');
    } catch (error) {
        console.error('Error loading subjects:', error);
    }
}

async function loadStudentsForClass(classId) {
    try {
        const { data, error } = await window.supabaseClient
            .from('enrollments')
            .select('student_id, students!inner(user_id, users!inner(full_name))')
            .eq('class_id', classId)
            .eq('status', 'Active');
        if (error) throw error;
        attendanceState.students = (data || []).map(e => ({
            student_id: e.student_id,
            full_name: e.students?.users?.full_name || 'Unknown',
        }));
        const sel = document.getElementById('attendanceStudentSelect');
        if (!sel) return;
        sel.innerHTML = '<option value="">Select student</option>' +
            attendanceState.students.map(s => `<option value="${s.student_id}">${escapeHtml(s.full_name)}</option>`).join('');
    } catch (error) {
        console.error('Error loading students:', error);
    }
}

let editingAttendanceId = null;

async function editAttendance(id) {
    const record = (attendanceState.records || []).find(r => r.attendance_id === id);
    if (!record) return alert('Record not found');

    editingAttendanceId = id;
    document.getElementById('editAttendanceId').value = id;
    document.getElementById('attendanceClassSelect').value = record.class_id || '';
    document.getElementById('attendanceDateInput').value = record.attendance_date ? record.attendance_date.split('T')[0] : '';
    document.getElementById('attendanceStatusSelect').value = record.status || 'Present';

    await loadStudentsForClass(record.class_id);
    document.getElementById('attendanceStudentSelect').value = record.student_id || '';

    document.getElementById('attendanceModalLabel').innerText = 'Edit Attendance';
    document.getElementById('saveAttendanceBtn').innerText = 'Update Record';
    new bootstrap.Modal(document.getElementById('attendanceModal')).show();
}

async function deleteAttendance(id) {
    if (!confirm('Delete this attendance record?')) return;
    const { error } = await window.supabaseClient.from('attendance').delete().eq('attendance_id', id);
    if (error) alert('Error: ' + error.message);
    else loadAttendanceRecords();
}

async function loadAttendanceRecords() {
    const emptyState = document.getElementById('attendanceEmptyState');
    const tableWrapper = document.getElementById('attendanceTableWrapper');
    const body = document.getElementById('attendanceRecordsTableBody');
    if (!body) return;

    body.innerHTML = '<tr><td colspan="6" class="text-center text-muted py-4">Loading...</td></tr>';
    if (emptyState) emptyState.classList.add('d-none');
    if (tableWrapper) tableWrapper.classList.remove('d-none');

    try {
        const { data, error } = await window.supabaseClient
            .from('attendance')
            .select(`
                attendance_id, attendance_date, status,
                class_id,
                students ( student_id, users ( full_name ) ),
                classes ( class_name ),
                recorded_by ( full_name )
            `)
            .order('attendance_date', { ascending: false })
            .limit(500);

        if (error) throw error;

        attendanceState.records = data || [];

        if (!attendanceState.records.length) {
            if (emptyState) emptyState.classList.remove('d-none');
            if (tableWrapper) tableWrapper.classList.add('d-none');
            body.innerHTML = '';
            updateAttendanceSummary([]);
            return;
        }

        if (tableWrapper) tableWrapper.classList.remove('d-none');
        if (emptyState) emptyState.classList.add('d-none');

        renderAttendanceTable();
        updateAttendanceSummary(attendanceState.records);
    } catch (error) {
        console.error('Error loading attendance:', error);
        body.innerHTML = '<tr><td colspan="5" class="text-center text-danger py-4">Failed to load: ' + error.message + '</td></tr>';
    }
}

function renderAttendanceTable() {
    const body = document.getElementById('attendanceRecordsTableBody');
    if (!body) return;

    const filtered = attendanceState.filter === 'all'
        ? attendanceState.records
        : attendanceState.records.filter(r => r.status === attendanceState.filter);

    const totalPages = Math.max(1, Math.ceil(filtered.length / attendanceState.pageSize));
    if (attendanceState.page > totalPages) attendanceState.page = totalPages;

    const start = (attendanceState.page - 1) * attendanceState.pageSize;
    const pageRecords = filtered.slice(start, start + attendanceState.pageSize);

    if (!pageRecords.length) {
        body.innerHTML = '<tr><td colspan="6" class="text-center text-muted py-4">No matching records</td></tr>';
        document.getElementById('attendancePaginationInfo').textContent = '0 of 0';
        document.getElementById('attendancePrevPage').disabled = true;
        document.getElementById('attendanceNextPage').disabled = true;
        return;
    }

    body.innerHTML = pageRecords.map(r => {
        const studentName = r.students?.users?.full_name || 'Unknown';
        const className = r.classes?.class_name || 'Unknown';
        const date = r.attendance_date ? new Date(r.attendance_date).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }) : 'N/A';
        const status = r.status || 'Unknown';
        const recordedBy = r.recorded_by?.full_name || 'Unknown';
        const statusBadge = status === 'Present' ? 'success' : status === 'Late' ? 'warning text-dark' : status === 'Permission' ? 'info' : 'danger';
        return `<tr>
            <td class="align-middle">${escapeHtml(studentName)}</td>
            <td class="align-middle">${escapeHtml(className)}</td>
            <td class="align-middle">${date}</td>
            <td class="align-middle"><span class="badge bg-${statusBadge}">${escapeHtml(status)}</span></td>
            <td class="align-middle">${escapeHtml(recordedBy)}</td>
            <td class="align-middle">
                <button class="btn btn-sm btn-outline-primary me-1" onclick="editAttendance(${r.attendance_id})"><i class="bi bi-pencil"></i></button>
                <button class="btn btn-sm btn-outline-danger" onclick="deleteAttendance(${r.attendance_id})"><i class="bi bi-trash"></i></button>
            </td>
        </tr>`;
    }).join('');

    document.getElementById('attendancePaginationInfo').textContent =
        `${filtered.length > 0 ? start + 1 : 0}–${Math.min(start + attendanceState.pageSize, filtered.length)} of ${filtered.length}`;

    document.getElementById('attendancePrevPage').disabled = attendanceState.page <= 1;
    document.getElementById('attendanceNextPage').disabled = attendanceState.page >= totalPages;
}

function updateAttendanceSummary(records) {
    const totalEl = document.getElementById('attendanceTotalRecords');
    const avgEl = document.getElementById('attendanceAvgRate');
    const classesEl = document.getElementById('attendanceClassesTracked');

    const total = records.length;
    const present = records.filter(r => r.status === 'Present' || r.status === 'Late').length;
    const rate = total > 0 ? Math.round((present / total) * 100) : 0;
    const unique = new Set(records.map(r => r.class_id)).size;

    if (totalEl) totalEl.textContent = String(total);
    if (avgEl) avgEl.textContent = `${rate}%`;
    if (classesEl) classesEl.textContent = String(unique);
}

function attachAttendanceListeners() {
    const refreshBtn = document.getElementById('refreshAttendanceBtn');
    if (refreshBtn) refreshBtn.addEventListener('click', loadAttendanceRecords);

    document.querySelectorAll('#attendanceFilterGroup .filter-status').forEach(btn => {
        btn.addEventListener('click', function () {
            document.querySelectorAll('#attendanceFilterGroup .filter-status').forEach(b => b.classList.remove('active'));
            this.classList.add('active');
            attendanceState.filter = this.dataset.filter;
            attendanceState.page = 1;
            renderAttendanceTable();
        });
    });

    document.getElementById('attendancePrevPage')?.addEventListener('click', function () {
        if (attendanceState.page > 1) {
            attendanceState.page--;
            renderAttendanceTable();
        }
    });

    document.getElementById('attendanceNextPage')?.addEventListener('click', function () {
        const filtered = attendanceState.filter === 'all'
            ? attendanceState.records
            : attendanceState.records.filter(r => r.status === attendanceState.filter);
        const totalPages = Math.max(1, Math.ceil(filtered.length / attendanceState.pageSize));
        if (attendanceState.page < totalPages) {
            attendanceState.page++;
            renderAttendanceTable();
        }
    });

    const classSelect = document.getElementById('attendanceClassSelect');
    if (classSelect) {
        classSelect.addEventListener('change', () => {
            if (classSelect.value) loadStudentsForClass(classSelect.value);
        });
    }

    const openBtn = document.getElementById('openAttendanceModalBtn');
    const closeBtn = document.getElementById('closeAttendanceModalBtn');
    const cancelBtn = document.getElementById('cancelAttendanceModalBtn');
    const saveBtn = document.getElementById('saveAttendanceBtn');
    const modalEl = document.getElementById('attendanceModal');
    const modal = modalEl ? new bootstrap.Modal(modalEl) : null;

    if (openBtn) openBtn.addEventListener('click', () => {
        editingAttendanceId = null;
        document.getElementById('editAttendanceId').value = '';
        document.getElementById('attendanceModalLabel').innerText = 'Record Attendance';
        document.getElementById('saveAttendanceBtn').innerText = 'Save Record';
        document.getElementById('attendanceForm').reset();
        document.getElementById('attendanceDateInput').value = new Date().toISOString().slice(0, 10);
        if (modal) modal.show();
    });
    if (closeBtn) closeBtn.addEventListener('click', () => modal?.hide());
    if (cancelBtn) cancelBtn.addEventListener('click', () => modal?.hide());

    if (saveBtn) {
        saveBtn.addEventListener('click', async () => {
            const editId = document.getElementById('editAttendanceId').value;
            const classId = document.getElementById('attendanceClassSelect').value;
            const subjectId = document.getElementById('attendanceSubjectSelect').value;
            const date = document.getElementById('attendanceDateInput').value;
            const studentId = document.getElementById('attendanceStudentSelect').value;
            const status = document.getElementById('attendanceStatusSelect').value;
            const user = getLoggedInUser();

            if (!classId || !subjectId || !date || !studentId) {
                alert('Please fill all fields.');
                return;
            }

            try {
                let error;
                if (editId) {
                    const res = await window.supabaseClient.from('attendance').update({
                        student_id: studentId, class_id: classId, subject_id: subjectId,
                        attendance_date: date, status
                    }).eq('attendance_id', editId);
                    error = res.error;
                } else {
                    const res = await window.supabaseClient.from('attendance').insert([{
                        student_id: studentId, class_id: classId, subject_id: subjectId,
                        attendance_date: date, status, recorded_by: user.user_id || null,
                        created_at: new Date().toISOString()
                    }]);
                    error = res.error;
                }

                if (error) {
                    alert('Failed: ' + error.message);
                    return;
                }

                editingAttendanceId = null;
                modal?.hide();
                document.getElementById('attendanceForm').reset();
                document.getElementById('editAttendanceId').value = '';
                document.getElementById('attendanceModalLabel').innerText = 'Record Attendance';
                document.getElementById('saveAttendanceBtn').innerText = 'Save Record';
                await loadAttendanceRecords();
            } catch (err) {
                alert('Error: ' + err.message);
            }
        });
    }

    const attModalEl = document.getElementById('attendanceModal');
    if (attModalEl) {
        attModalEl.addEventListener('hidden.bs.modal', () => {
            editingAttendanceId = null;
            document.getElementById('editAttendanceId').value = '';
            document.getElementById('attendanceModalLabel').innerText = 'Record Attendance';
            document.getElementById('saveAttendanceBtn').innerText = 'Save Record';
        });
    }
}
// admin attendance finish

function escapeHtml(str) {
    if (!str) return '';
    return String(str).replace(/[&<>"']/g, (s) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[s]);
}

// admin financial reports start
function setFinancialDateRange(range) {
    const { start, end } = getFinancialRangeDates(range);
    financialState.activeRange = range;
    financialState.startDate = start;
    financialState.endDate = end;
    const rangeSelect = document.getElementById('rangeSelect');
    if (rangeSelect) {
        rangeSelect.value = range;
    }
}

function getFinancialRangeDates(range) {
    const now = new Date();
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let start;

    if (range === 'mtd') {
        start = new Date(now.getFullYear(), now.getMonth(), 1);
    } else if (range === 'ytd') {
        start = new Date(now.getFullYear(), 0, 1);
    } else {
        start = new Date(now.getFullYear(), now.getMonth() - 5, 1);
    }

    return {
        start: formatDateInput(start),
        end: formatDateInput(end),
    };
}

function formatDateInput(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function attachFinancialReportListeners() {
    const rangeSelect = document.getElementById('rangeSelect');
    if (rangeSelect) {
        rangeSelect.addEventListener('change', async (event) => {
            setFinancialDateRange(event.target.value);
            await refreshFinancialReport();
        });
    }

    const exportButton = document.getElementById('exportReportBtn');
    if (exportButton) {
        exportButton.addEventListener('click', () => exportFinancialCSV());
    }
}

async function refreshFinancialReport() {
    renderFinancialLoadingStates();
    const payments = await fetchFinancialPayments();
    financialState.payments = payments;
    const expenses = await fetchFinancialExpenses();
    renderFinancialCards(payments, expenses);
    renderFinancialCharts(payments, expenses);
    renderRecentTransactions(payments);
}

async function fetchFinancialPayments() {
    try {
        const { data, error } = await window.supabaseClient
            .from('fee_payments')
            .select(`
                payment_id,
                amount_paid,
                payment_date,
                payment_status,
                payment_method,
                students ( student_id, users ( full_name ) ),
                fee_types ( fee_name )
            `)
            .gte('payment_date', financialState.startDate)
            .lte('payment_date', financialState.endDate)
            .order('payment_date', { ascending: false })
            .limit(1000);

        if (error) {
            console.error('Failed to load fee payments:', error);
            return [];
        }

        return data || [];
    } catch (error) {
        console.error('Failed to load fee payments:', error);
        return [];
    }
}

async function fetchFinancialExpenses() {
    try {
        const { data, error } = await window.supabaseClient
            .from('expenses')
            .select('amount, expense_date')
            .gte('expense_date', financialState.startDate)
            .lte('expense_date', financialState.endDate)
            .limit(1000);

        if (error) {
            return null;
        }

        return (data || []).reduce((sum, row) => sum + Number(row.amount || 0), 0);
    } catch (error) {
        return null;
    }
}

function renderFinancialLoadingStates() {
    const ids = ['revenueCardValue', 'expensesCardValue', 'profitCardValue', 'pendingCardValue', 'transactionsCount'];
    ids.forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.textContent = 'Loading...';
    });

    const body = document.getElementById('transactionsTableBody');
    if (body) {
        body.innerHTML = '<tr><td colspan="6" class="px-4 py-16 text-center text-slate-400">Loading transactions…</td></tr>';
    }
}

function renderFinancialCards(payments, expenses) {
    const revenue = payments.reduce((sum, payment) => sum + Number(payment.amount_paid || 0), 0);
    const pendingCount = payments.filter((payment) => {
        const status = String(payment.payment_status || '').toLowerCase();
        return status === 'unpaid' || status === 'partial';
    }).length;
    const expensesValue = expenses !== null ? expenses : Math.round(revenue * 0.25);
    const netProfit = revenue - expensesValue;

    const setText = (id, value) => {
        const el = document.getElementById(id);
        if (el) el.textContent = value;
    };

    setText('revenueCardValue', formatCurrency(revenue));
    setText('expensesCardValue', formatCurrency(expensesValue));
    setText('profitCardValue', formatCurrency(netProfit));
    setText('pendingCardValue', String(pendingCount));

    const expensesNote = document.getElementById('expensesCardNote');
    if (expensesNote) {
        expensesNote.textContent = expenses !== null
            ? 'Based on actual expense records in the selected range.'
            : 'Using a dynamic placeholder because no expenses table is available.';
    }
}

function renderFinancialCharts(payments, expenses) {
    const labels = buildMonthLabels(financialState.startDate, financialState.endDate);
    const revenueByMonth = labels.map((label) => getMonthlyTotal(payments, label, 'revenue'));
    const expenseByMonth = labels.map((label) => getMonthlyTotal(payments, label, 'expense', expenses));
    const feeTypeBuckets = payments.reduce((acc, payment) => {
        const type = payment.fee_types?.fee_name || 'Unknown';
        acc[type] = (acc[type] || 0) + Number(payment.amount_paid || 0);
        return acc;
    }, {});

    renderRevenueExpensesChart(labels, revenueByMonth, expenseByMonth);
    renderRevenueByTypeChart(feeTypeBuckets);
    renderRevenueTrendChart(labels, revenueByMonth);
}

function buildMonthLabels(startDate, endDate) {
    const start = new Date(startDate);
    const end = new Date(endDate);
    const labels = [];
    const iter = new Date(start.getFullYear(), start.getMonth(), 1);
    while (iter <= end) {
        labels.push(iter.toLocaleString('en-US', { month: 'short', year: 'numeric' }));
        iter.setMonth(iter.getMonth() + 1);
    }
    return labels.slice(-6);
}

function getMonthlyTotal(payments, periodLabel, type, expenses) {
    if (type === 'expense') {
        if (expenses === null) {
            return Math.round((payments.reduce((sum, p) => sum + Number(p.amount_paid || 0), 0) || 0) * 0.25 / Math.max(1, buildMonthLabels(financialState.startDate, financialState.endDate).length));
        }
        return 0;
    }

    return payments.reduce((sum, payment) => {
        const paymentDate = new Date(payment.payment_date);
        const label = paymentDate.toLocaleString('en-US', { month: 'short', year: 'numeric' });
        if (label === periodLabel) {
            return sum + Number(payment.amount_paid || 0);
        }
        return sum;
    }, 0);
}

function renderRevenueExpensesChart(labels, revenueData, expenseData) {
    const ctx = document.getElementById('revenueExpensesChart');
    if (!ctx) return;
    if (financialState.chartInstances.revenueExpenses) {
        financialState.chartInstances.revenueExpenses.destroy();
    }
    financialState.chartInstances.revenueExpenses = new Chart(ctx, {
        type: 'bar',
        data: {
            labels,
            datasets: [
                {
                    label: 'Revenue',
                    data: revenueData,
                    backgroundColor: '#2563eb',
                    borderRadius: 12,
                    borderSkipped: false,
                },
                {
                    label: 'Expenses',
                    data: expenseData,
                    backgroundColor: '#ec4899',
                    borderRadius: 12,
                    borderSkipped: false,
                },
            ],
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { labels: { color: '#334155' } },
                tooltip: { mode: 'index', intersect: false },
            },
            scales: {
                x: { ticks: { color: '#475569' }, grid: { display: false } },
                y: { ticks: { color: '#475569' }, grid: { color: 'rgba(148, 163, 184, 0.2)' } },
            },
        },
    });
}

function renderRevenueByTypeChart(buckets) {
    const ctx = document.getElementById('revenueByTypeChart');
    if (!ctx) return;
    if (financialState.chartInstances.revenueByType) {
        financialState.chartInstances.revenueByType.destroy();
    }

    const labels = Object.keys(buckets);
    const values = Object.values(buckets);
    const colors = ['#2563eb', '#ec4899', '#fbbf24', '#14b8a6', '#818cf8', '#f97316'];

    financialState.chartInstances.revenueByType = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels,
            datasets: [{ data: values, backgroundColor: labels.map((_, index) => colors[index % colors.length]), hoverOffset: 12 }],
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { position: 'bottom', labels: { color: '#334155', boxWidth: 14 } },
                tooltip: { callbacks: { label: (context) => `${context.label}: ${formatCurrency(context.parsed)} (${Math.round((context.parsed / values.reduce((a, b) => a + b, 0) || 1) * 100)}%)` } },
            },
        },
    });
}

function renderRevenueTrendChart(labels, values) {
    const ctx = document.getElementById('revenueTrendChart');
    if (!ctx) return;
    if (financialState.chartInstances.revenueTrend) {
        financialState.chartInstances.revenueTrend.destroy();
    }
    financialState.chartInstances.revenueTrend = new Chart(ctx, {
        type: 'line',
        data: {
            labels,
            datasets: [
                {
                    label: 'Revenue Trend',
                    data: values,
                    borderColor: '#2563eb',
                    backgroundColor: 'rgba(37, 99, 235, 0.16)',
                    fill: true,
                    tension: 0.35,
                    pointRadius: 4,
                    pointBackgroundColor: '#1d4ed8',
                },
            ],
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
                x: { ticks: { color: '#475569' }, grid: { display: false } },
                y: { ticks: { color: '#475569' }, grid: { color: 'rgba(148, 163, 184, 0.2)' }, beginAtZero: true },
            },
        },
    });
}

function renderRecentTransactions(payments) {
    const body = document.getElementById('transactionsTableBody');
    const countLabel = document.getElementById('transactionsCount');
    if (!body) return;

    const rows = (payments || []).slice(0, 10).map((payment) => {
        const studentName = payment.students?.users?.full_name || 'Unknown Student';
        const feeType = payment.fee_types?.fee_name || 'Unknown fee';
        const amount = formatCurrency(Number(payment.amount_paid || 0));
        const method = payment.payment_method || 'Unknown';
        const date = payment.payment_date ? new Date(payment.payment_date).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }) : 'N/A';
        const status = String(payment.payment_status || 'Unknown');
        const badgeClass = status.toLowerCase() === 'paid' ? 'bg-emerald-100 text-emerald-700' : status.toLowerCase() === 'partial' || status.toLowerCase() === 'unpaid' ? 'bg-amber-100 text-amber-700' : 'bg-rose-100 text-rose-700';

        return `
            <tr class="border-b border-slate-200 last:border-transparent hover:bg-slate-50">
                <td class="px-4 py-4 font-medium text-slate-900">${escapeHtml(studentName)}</td>
                <td class="px-4 py-4 text-slate-700">${escapeHtml(feeType)}</td>
                <td class="px-4 py-4 text-slate-900">${amount}</td>
                <td class="px-4 py-4 text-slate-700">${escapeHtml(method)}</td>
                <td class="px-4 py-4 text-slate-700">${date}</td>
                <td class="px-4 py-4"><span class="inline-flex rounded-full px-3 py-1 text-xs font-semibold ${badgeClass}">${escapeHtml(status)}</span></td>
            </tr>`;
    });

    body.innerHTML = rows.length > 0 ? rows.join('') : '<tr><td colspan="6" class="px-4 py-16 text-center text-slate-400">No transactions found for this date range.</td></tr>';
    if (countLabel) countLabel.textContent = `${Math.min(payments.length, 10)} latest transactions`; 
}

function exportFinancialCSV() {
    const payments = financialState.payments || [];
    if (!payments.length) {
        alert('There is no transaction data to export for the selected date range.');
        return;
    }

    const header = ['Student', 'Fee Type', 'Amount', 'Payment Method', 'Date', 'Status'];
    const rows = payments.slice(0, 1000).map((payment) => [
        payment.students?.users?.full_name || 'Unknown Student',
        payment.fee_types?.fee_name || 'Unknown Fee',
        Number(payment.amount_paid || 0).toFixed(2),
        payment.payment_method || 'Unknown',
        payment.payment_date ? new Date(payment.payment_date).toLocaleDateString('en-US') : 'N/A',
        payment.payment_status || 'Unknown',
    ]);

    const csvLines = [header, ...rows].map((row) => row.map((value) => `"${String(value).replace(/"/g, '""')}"`).join(','));
    const csvContent = csvLines.join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `financial-report-${financialState.startDate}-to-${financialState.endDate}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
}
// admin financial reports finish

// admin user management start
 async function fetchUserManagementStats() {
    try {
        const [totalRes, studentsRes, teachersRes, activeRes] = await Promise.all([
            window.supabaseClient.from('users').select('user_id', { count: 'exact', head: true }),
            window.supabaseClient.from('students').select('student_id', { count: 'exact', head: true }),
            window.supabaseClient.from('teachers').select('teacher_id', { count: 'exact', head: true }),
            window.supabaseClient.from('users').select('user_id', { count: 'exact', head: true }).eq('status', 'Active'),
        ]);
        if (totalRes.error) throw totalRes.error;
        const setText = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
        setText('stat-total-users', totalRes.count || 0);
        setText('stat-students', studentsRes.count || 0);
        setText('stat-teachers', teachersRes.count || 0);
        setText('stat-active', activeRes.count || 0);
    } catch (error) {
        console.error('fetchUserManagementStats failed:', error);
    }
}

async function getRoleIdMap() {
    if (window._roleIdMap) return window._roleIdMap;
    const { data } = await window.supabaseClient.from('roles').select('role_id, role_name').order('role_id');
    window._roleIdMap = {};
    if (data) data.forEach(r => window._roleIdMap[r.role_name.toLowerCase()] = r.role_id);
    return window._roleIdMap;
}

async function populateRoleFilter() {
    const select = document.getElementById('roleFilter');
    if (!select) return;
    const roleMap = await getRoleIdMap();
    const reverseMap = {};
    for (const [name, id] of Object.entries(roleMap)) reverseMap[id] = name;
    select.innerHTML = '<option value="">All Roles</option>';
    for (const [id, name] of Object.entries(reverseMap).sort((a, b) => a[0] - b[0])) {
        const label = name.charAt(0).toUpperCase() + name.slice(1);
        select.innerHTML += `<option value="${id}">${label}</option>`;
    }
}

async function getRoleNameMap() {
    if (window._roleNameMap) return window._roleNameMap;
    const { data } = await window.supabaseClient.from('roles').select('role_id, role_name');
    window._roleNameMap = {};
    if (data) data.forEach(r => window._roleNameMap[r.role_id] = r.role_name);
    return window._roleNameMap;
}

 async function fetchAndRenderUsers() {
    try {
        const searchTerm = document.getElementById('searchInput').value.toLowerCase();
        const roleFilterId = document.getElementById('roleFilter').value;
        const statusFilter = document.getElementById('statusFilter').value;

         let query = window.supabaseClient
            .from('users')
            .select('user_id, full_name, email, phone, role_id, status, created_at');

         if (searchTerm) {
            query = query.or(`full_name.ilike.%${searchTerm}%,email.ilike.%${searchTerm}%`);
        }

         if (roleFilterId) {
            query = query.eq('role_id', Number(roleFilterId));
        }

         if (statusFilter) {
            query = query.eq('status', statusFilter);
        }

         const { data: users, error } = await query.order('created_at', { ascending: false });

        if (error) {
            console.error('Error fetching users:', error);
            alert('Failed to load users: ' + error.message);
            return;
        }

        await renderUsersTable(users);
    } catch (error) {
        console.error('Error in fetchAndRenderUsers:', error);
        alert('Error: ' + error.message);
    }
}

// Render user data as HTML table rows with avatars, badges, and action buttons
async function renderUsersTable(users) {
    window._allUsers = users || [];
    const roleNameMap = await getRoleNameMap();
    const ROLE_ID_TO_NAME = roleNameMap;
    const tableBody = document.getElementById('usersTableBody');

    if (!users || users.length === 0) {
        tableBody.innerHTML = '<tr><td colspan="6" class="text-center text-muted py-4">No users found</td></tr>';
        return;
    }

     tableBody.innerHTML = users.map(user => {
        const roleName = ROLE_ID_TO_NAME[user.role_id] || 'Unknown';
        
        // Generate avatar: initials of full name in a circle
        const initials = user.full_name
            .split(' ')
            .map(name => name.charAt(0))
            .join('')
            .toUpperCase()
            .slice(0, 2);

        // Determine avatar background color based on role
        const roleNameLower = roleName.toLowerCase();
        let avatarBg = 'bg-secondary';
        if (roleNameLower === 'admin') avatarBg = 'bg-danger';
        else if (roleNameLower === 'teacher') avatarBg = 'bg-primary';
        else if (roleNameLower === 'student') avatarBg = 'bg-success';
        else if (roleNameLower === 'staff') avatarBg = 'bg-warning';

        // Format join date: convert ISO string to readable format
        const joinDate = new Date(user.created_at).toLocaleDateString('en-US', {
            year: 'numeric',
            month: 'short',
            day: 'numeric'
        });

        // Get role badge color class
        const roleBadgeClass = getRoleBadgeClass(roleName);

        // Determine status badge color (green for Active, red for Inactive)
        const statusBadgeClass = user.status === 'Active' ? 'success' : 'danger';

        // Return HTML row with all user information
        return `
            <tr>
                <td class="align-middle">
                    <div class="d-flex align-items-center gap-2">
                        <div class="rounded-circle ${avatarBg} text-white d-flex align-items-center justify-content-center" style="width: 36px; height: 36px; font-weight: bold; font-size: 12px;">
                            ${initials}
                        </div>
                        <strong>${user.full_name || 'N/A'}</strong>
                    </div>
                </td>
                <td class="align-middle">
                    <div class="small">
                        <div><i class="bi bi-envelope me-1"></i>${user.email || 'N/A'}</div>
                        <div class="text-muted"><i class="bi bi-telephone me-1"></i>${user.phone || 'N/A'}</div>
                    </div>
                </td>
                <td class="align-middle">
                    <span class="badge bg-${roleBadgeClass}">${roleName}</span>
                </td>
                <td class="align-middle">
                    <span class="badge bg-${statusBadgeClass}">${user.status}</span>
                </td>
                <td class="align-middle text-muted small">${joinDate}</td>
                <td class="align-middle">
                    <button class="btn btn-sm btn-outline-primary me-2" onclick="editUser(${user.user_id})" title="Edit user">
                        <i class="bi bi-pencil"></i>
                    </button>
                    <button class="btn btn-sm btn-outline-danger" onclick="deleteUser(${user.user_id})" title="Delete user">
                        <i class="bi bi-trash"></i>
                    </button>
                </td>
            </tr>
        `;
    }).join('');
}

// Get Bootstrap badge color class based on role name
function getRoleBadgeClass(roleName) {
    const roleNameLower = roleName.toLowerCase();
    switch (roleNameLower) {
        case 'admin': return 'danger';
        case 'teacher': return 'primary';
        case 'student': return 'success';
        case 'staff': return 'warning';
        case 'parent': return 'secondary';
        default: return 'secondary';
    }
}

async function saveUser() {
    try {
        const fullName = document.getElementById('fullNameInput').value.trim();
        const email = document.getElementById('emailInput').value.trim();
        const phone = document.getElementById('phoneInput').value.trim();
        const roleId = parseInt(document.getElementById('roleSelect').value);
        const status = document.getElementById('statusSelect').value;
        const gender = document.getElementById('genderSelect').value || 'Unknown';
        const address = document.getElementById('addressInput').value.trim();

        if (!fullName || !email || !roleId) {
            alert('Please fill in all required fields (Full Name, Email, Role)');
            return;
        }

        const username = email.split('@')[0];
        const payload = {
            full_name: fullName,
            email: email,
            phone: phone,
            username: username,
            role_id: roleId,
            status: status,
            gender: gender,
            address: address
        };

        let error;

        if (editingUserId) {
            const password = document.getElementById('passwordInput').value.trim();
            if (password) {
                payload.password = password;
            }
            const { error: updateError } = await window.supabaseClient
                .from('users')
                .update(payload)
                .eq('user_id', editingUserId);
            error = updateError;
        } else {
            const password = document.getElementById('passwordInput').value.trim() || 'default123';
            payload.password = password;
            payload.created_at = new Date().toISOString();

            const { error: insertError } = await window.supabaseClient
                .from('users')
                .insert([payload]);
            error = insertError;
        }

        if (error) {
            if (error.message && error.message.toLowerCase().includes('row-level security policy')) {
                alert('Failed to save user: Row Level Security is blocking.\nPlease add appropriate policies in Supabase, or disable RLS for this table while testing.');
            } else {
                alert('Error saving user: ' + error.message);
            }
            return;
        }

        const wasEditing = !!editingUserId;
        const modal = bootstrap.Modal.getInstance(document.getElementById('addUserModal'));
        if (modal) modal.hide();
        document.getElementById('addUserForm').reset();
        editingUserId = null;
        document.getElementById('addUserModalLabel').textContent = 'Add New User';
        document.getElementById('submitAddUserBtn').textContent = 'Add User';

        await Promise.all([fetchUserManagementStats(), fetchAndRenderUsers()]);
        alert(wasEditing ? 'User updated successfully!' : 'User added successfully!');
    } catch (error) {
        console.error('Error saving user:', error);
        alert('Error: ' + error.message);
    }
}

// Delete user from Supabase with confirmation dialog
async function deleteUser(userId) {
    try {
        if (!confirm('Are you sure you want to delete this user? This action cannot be undone.')) {
            return;
        }

        await window.supabaseClient.from('students').delete().eq('user_id', userId);
        await window.supabaseClient.from('teachers').delete().eq('user_id', userId);
        await window.supabaseClient.from('staff').delete().eq('user_id', userId);
        await window.supabaseClient.from('parents').delete().eq('user_id', userId);

        const { error } = await window.supabaseClient
            .from('users')
            .delete()
            .eq('user_id', userId);

        if (error) {
            alert('Error deleting user: ' + error.message);
            return;
        }

        await Promise.all([fetchUserManagementStats(), fetchAndRenderUsers()]);
        alert('User deleted successfully!');
    } catch (error) {
        console.error('Error deleting user:', error);
        alert('Error: ' + error.message);
    }
}

async function editUser(userId) {
    const user = (window._allUsers || []).find(u => u.user_id === userId);
    if (!user) {
        alert('User not found');
        return;
    }

    editingUserId = userId;
    document.getElementById('fullNameInput').value = user.full_name || '';
    document.getElementById('emailInput').value = user.email || '';
    document.getElementById('phoneInput').value = user.phone || '';
    document.getElementById('genderSelect').value = user.gender || 'Unknown';
    document.getElementById('passwordInput').value = '';
    document.getElementById('addressInput').value = user.address || '';

    await populateRoleSelect(user.role_id);
    document.getElementById('statusSelect').value = user.status || 'Active';

    document.getElementById('addUserModalLabel').textContent = 'Edit User';
    document.getElementById('submitAddUserBtn').textContent = 'Update User';

    const modal = new bootstrap.Modal(document.getElementById('addUserModal'));
    modal.show();
}

async function populateRoleSelect(selectedRoleId) {
    const select = document.getElementById('roleSelect');
    if (!select) return;
    const roleNameMap = await getRoleNameMap();
    select.innerHTML = '<option value="">Select a role</option>';
    for (const [id, name] of Object.entries(roleNameMap)) {
        const sel = Number(id) === Number(selectedRoleId) ? ' selected' : '';
        select.innerHTML += `<option value="${id}"${sel}>${name}</option>`;
    }
}

// Attach event listeners to search input, filter dropdowns, add user button, and form submission
function attachUserManagementEventListeners() {
    try {
        // Search input: debounce search to avoid excessive database queries (300ms delay)
        const searchInput = document.getElementById('searchInput');
        if (searchInput) {
            let debounceTimer;
            searchInput.addEventListener('input', () => {
                clearTimeout(debounceTimer);
                debounceTimer = setTimeout(() => {
                    fetchAndRenderUsers();
                }, 300);
            });
        }

         const roleFilter = document.getElementById('roleFilter');
        if (roleFilter) {
            roleFilter.addEventListener('change', () => {
                fetchAndRenderUsers();
            });
        }

         const statusFilter = document.getElementById('statusFilter');
        if (statusFilter) {
            statusFilter.addEventListener('change', () => {
                fetchAndRenderUsers();
            });
        }

         const addUserBtn = document.getElementById('addUserBtn');
        if (addUserBtn) {
            addUserBtn.addEventListener('click', async () => {
                document.getElementById('addUserForm').reset();
                await populateRoleSelect();
                const modal = new bootstrap.Modal(document.getElementById('addUserModal'));
                modal.show();
            });
        }

         const submitBtn = document.getElementById('submitAddUserBtn');
        if (submitBtn) {
            submitBtn.addEventListener('click', async () => {
                await saveUser();
            });
        }
          const form = document.getElementById('addUserForm');
        if (form) {
            form.addEventListener('submit', (e) => {
                e.preventDefault();
                saveUser();
            });
        }

        const addModal = document.getElementById('addUserModal');
        if (addModal) {
            addModal.addEventListener('hidden.bs.modal', () => {
                editingUserId = null;
                document.getElementById('addUserModalLabel').textContent = 'Add New User';
                document.getElementById('submitAddUserBtn').textContent = 'Add User';
                document.getElementById('addUserForm').reset();
            });
        }
    } catch (error) {
        console.error('Error attaching event listeners:', error);
    }
}
// admin user management finish

// admin academic settings start
// ===============================
// ACADEMIC SETTINGS: Tabs + Supabase data
// ===============================

async function initializeAcademicSettings() {
    if (!window.supabaseClient) return;
    setupAcademicTabs();
    await Promise.all([
        fetchClassesAndRender(),
        fetchSubjectsAndRender(),
        fetchAcademicYearConfig(),
        fetchGradingSystemAndRender()
    ]);
    await attachAcademicEventListeners();
}

function setupAcademicTabs() {
    const tabButtons = document.querySelectorAll('.tab-btn');
    const panes = document.querySelectorAll('.tab-pane');

    // Attach click handlers
    tabButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            // mark active button
            tabButtons.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');

            // show only the selected pane
            const target = btn.getAttribute('data-tab');
            panes.forEach(p => p.classList.add('d-none'));
            const active = document.getElementById(target);
            if (active) {
                active.classList.remove('d-none');
                // small fade animation
                active.classList.add('fade-in');
                setTimeout(() => active.classList.remove('fade-in'), 260);
            }

            // persist selection
            try { localStorage.setItem('academicActiveTab', target); } catch (e) { /* ignore */ }
        });
    });

     const saved = (() => { try { return localStorage.getItem('academicActiveTab'); } catch(e){ return null } })();
    const initiallyActive = saved ? Array.from(tabButtons).find(b => b.getAttribute('data-tab') === saved) : Array.from(tabButtons).find(b => b.classList.contains('active')) || tabButtons[0];
    if (initiallyActive) {
        tabButtons.forEach(b => b.classList.remove('active'));
        initiallyActive.classList.add('active');
        const target = initiallyActive.getAttribute('data-tab');
        panes.forEach(p => p.classList.add('d-none'));
        const activePane = document.getElementById(target);
        if (activePane) {
            activePane.classList.remove('d-none');
            activePane.classList.add('fade-in');
            setTimeout(() => activePane.classList.remove('fade-in'), 260);
        }
    }
}

async function fetchClassesAndRender() {
    const tbody = document.getElementById('classesTableBody');
    if (!tbody) return;
    tbody.innerHTML = '<tr><td colspan="6" class="text-center text-muted py-4">Loading classes...</td></tr>';
    try {
        const { data: classes, error } = await window.supabaseClient
            .from('classes')
            .select('*')
            .order('class_id', { ascending: true });
        if (error) throw error;

        const { data: allSections } = await window.supabaseClient
            .from('sections')
            .select('class_id, section_name, room_name');

        const { data: allUsers } = await window.supabaseClient
            .from('users')
            .select('user_id, full_name');

        const userMap = {};
        (allUsers || []).forEach(u => { userMap[u.user_id] = u.full_name; });

        const { data: allTeachers } = await window.supabaseClient
            .from('teachers')
            .select('teacher_id, user_id');

        const teacherNameMap = {};
        (allTeachers || []).forEach(t => {
            const fn = userMap[t.user_id];
            if (fn) teacherNameMap[t.teacher_id] = fn;
        });

        const { data: classSubjects } = await window.supabaseClient
            .from('class_subjects')
            .select('class_id, teacher_id');

        const sectionsByClass = {};
        const roomsByClass = {};
        (allSections || []).forEach(s => {
            if (!sectionsByClass[s.class_id]) sectionsByClass[s.class_id] = [];
            sectionsByClass[s.class_id].push(s.section_name);
            if (s.room_name) {
                if (!roomsByClass[s.class_id]) roomsByClass[s.class_id] = new Set();
                roomsByClass[s.class_id].add(s.room_name);
            }
        });

        const teachersByClass = {};
        (classSubjects || []).forEach(cs => {
            const name = teacherNameMap[cs.teacher_id];
            if (name && cs.class_id) {
                if (!teachersByClass[cs.class_id]) teachersByClass[cs.class_id] = new Set();
                teachersByClass[cs.class_id].add(name);
            }
        });

        const items = await Promise.all((classes || []).map(async (c) => {
            let names = teachersByClass[c.class_id] ? [...teachersByClass[c.class_id]] : [];
            if (!names.length && c.teacher_id && teacherNameMap[c.teacher_id]) {
                names = [teacherNameMap[c.teacher_id]];
            }
            const { count } = await window.supabaseClient
                .from('enrollments')
                .select('enrollment_id', { count: 'exact', head: true })
                .eq('class_id', c.class_id);
            const sectionNames = sectionsByClass[c.class_id] || [];
            const roomNames = roomsByClass[c.class_id] ? [...roomsByClass[c.class_id]] : [];
            return Object.assign({}, c, { teacher_name: names.length ? names.join(', ') : 'Unassigned', student_count: count || 0, section_names: sectionNames, room_names: roomNames });
        }));

        renderClassesGrid(items);
    } catch (err) {
        console.error('fetchClassesAndRender', err);
        tbody.innerHTML = `<tr><td colspan="6" class="text-center text-danger py-4">Failed to load classes: ${err.message}</td></tr>`;
    }
}

async function editClass(classId) {
    if (!window.classModalInstance) {
        const el = document.getElementById('classModal');
        if (!el) return;
        window.classModalInstance = new bootstrap.Modal(el);
    }
    try {
        const { data: cls, error } = await window.supabaseClient
            .from('classes')
            .select('*')
            .eq('class_id', classId)
            .single();
        if (error || !cls) throw error || new Error('Class not found');

        const { data: sections } = await window.supabaseClient
            .from('sections')
            .select('section_name, room_name')
            .eq('class_id', classId);

        const sectionRoom = (sections || []).find(s => s.room_name)?.room_name || '';

        editingClassId = classId;
        document.getElementById('classNameInput').value = cls.class_name || '';
        document.getElementById('classTeacherSelect').value = cls.teacher_id || '';
        document.getElementById('classRoomInput').value = sectionRoom;
        document.getElementById('classSectionInput').value = (sections || []).map(s => s.section_name).join(', ');
        document.getElementById('classModalLabel').textContent = 'Edit Class';
        document.querySelector('#classForm button[type="submit"]').textContent = 'Update Class';
        window.classModalInstance.show();
    } catch (err) {
        console.error('editClass', err);
        alert('Failed to load class data: ' + err.message);
    }
}

async function deleteClass(classId) {
    if (!confirm('Delete this class? This cannot be undone.')) return;

    // Get enrollments for this class to cascade further
    const { data: enrollments } = await window.supabaseClient
        .from('enrollments')
        .select('enrollment_id')
        .eq('class_id', classId);
    const enrollmentIds = (enrollments || []).map(e => e.enrollment_id);

    // Delete child records in FK order
    if (enrollmentIds.length) {
        await window.supabaseClient.from('enrollment_subjects').delete().in('enrollment_id', enrollmentIds);
    }
    await window.supabaseClient.from('exam_results').delete().eq('class_id', classId);
    await window.supabaseClient.from('enrollments').delete().eq('class_id', classId);
    await window.supabaseClient.from('class_subjects').delete().eq('class_id', classId);
    await window.supabaseClient.from('exams').delete().eq('class_id', classId);
    await window.supabaseClient.from('attendance').delete().eq('class_id', classId);
    await window.supabaseClient.from('sections').delete().eq('class_id', classId);

    const { error } = await window.supabaseClient.from('classes').delete().eq('class_id', classId);
    if (error) alert('Error: ' + error.message);
    else fetchClassesAndRender();
}

function renderClassesGrid(classes) {
    const tbody = document.getElementById('classesTableBody');
    if (!tbody) return;
    if (!classes || classes.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" class="text-center text-muted py-4">No classes found</td></tr>';
        return;
    }

    tbody.innerHTML = classes.map(c => `
        <tr>
            <td class="px-3 py-2">${escapeHtml(c.class_name || c.name || '')}</td>
            <td class="px-3 py-2">${escapeHtml(c.teacher_name || 'Unassigned')}</td>
            <td class="px-3 py-2">${c.student_count || 0}</td>
            <td class="px-3 py-2">${escapeHtml((c.room_names || []).join(', '))}</td>
            <td class="px-3 py-2">${escapeHtml((c.section_names || []).join(', '))}</td>
            <td class="px-3 py-2">
                <button class="btn btn-sm btn-outline-primary me-2" onclick="editClass(${c.class_id})">Edit</button>
                <button class="btn btn-sm btn-outline-danger" onclick="deleteClass(${c.class_id})">Delete</button>
            </td>
        </tr>
    `).join('');

}

let editingSubjectId = null;

async function editSubject(subjectId) {
    const [subRes, csRes] = await Promise.all([
        window.supabaseClient.from('subjects').select('*').eq('subject_id', subjectId).single(),
        window.supabaseClient.from('class_subjects').select('class_id, teacher_id').eq('subject_id', subjectId).maybeSingle()
    ]);
    if (!subRes.data) return alert('Subject not found');
    editingSubjectId = subjectId;
    document.getElementById('subjectNameInput').value = subRes.data.subject_name || '';
    document.getElementById('subjectCodeInput').value = subRes.data.subject_code || '';
    document.getElementById('subjectDescriptionInput').value = subRes.data.description || '';
    document.getElementById('subjectStatusSelect').value = subRes.data.status || 'Active';
    await populateSubjectAssignmentDropdowns();
    document.getElementById('subjectClassSelect').value = csRes.data?.class_id || '';
    document.getElementById('subjectTeacherSelect').value = csRes.data?.teacher_id || '';
    document.getElementById('addSubjectModalLabel').textContent = 'Edit Subject';
    document.querySelector('#addSubjectForm button[type="submit"]').textContent = 'Update Subject';
    new bootstrap.Modal(document.getElementById('addSubjectModal')).show();
}

async function deleteSubject(subjectId) {
    if (!confirm('Delete this subject?')) return;
    const { error } = await window.supabaseClient.from('subjects').delete().eq('subject_id', subjectId);
    if (error) alert('Error: ' + error.message);
    else fetchSubjectsAndRender();
}

 async function fetchSubjectsAndRender() {
    const tbody = document.getElementById('subjectsTableBody');
    if (!tbody) return;
    tbody.innerHTML = '<tr><td colspan="7" class="p-4 text-center text-gray-500">Loading subjects...</td></tr>';
    try {
        const [subRes, csRes, clsRes, teaRes, usrRes] = await Promise.all([
            window.supabaseClient.from('subjects').select('*').order('subject_name', { ascending: true }),
            window.supabaseClient.from('class_subjects').select('subject_id, class_id, teacher_id'),
            window.supabaseClient.from('classes').select('class_id, class_name'),
            window.supabaseClient.from('teachers').select('teacher_id, user_id, qualification, teacher_code'),
            window.supabaseClient.from('users').select('user_id, full_name')
        ]);
        if (subRes.error) throw subRes.error;

        const classNameMap = {};
        (clsRes.data || []).forEach(c => { classNameMap[c.class_id] = c.class_name; });

        const userMap = {};
        (usrRes.data || []).forEach(u => { userMap[u.user_id] = u.full_name; });

        const teacherNameMap = {};
        (teaRes.data || []).forEach(t => {
            teacherNameMap[t.teacher_id] = t.qualification || t.teacher_code || userMap[t.user_id] || 'Unknown';
        });

        const csMap = {};
        (csRes.data || []).forEach(cs => { csMap[cs.subject_id] = cs; });

        const data = (subRes.data || []).map(s => {
            const cs = csMap[s.subject_id];
            return Object.assign({}, s, {
                assigned_class: cs ? classNameMap[cs.class_id] || '' : '',
                assigned_teacher: cs ? teacherNameMap[cs.teacher_id] || '' : ''
            });
        });

        if (!data || data.length === 0) {
            tbody.innerHTML = '<tr><td colspan="7" class="p-4 text-center text-gray-500">No subjects found</td></tr>';
            return;
        }
        renderSubjectsTable(data);
    } catch (err) {
        console.error('fetchSubjectsAndRender', err);
        tbody.innerHTML = `<tr><td colspan="7" class="p-4 text-red-500">Failed to load subjects: ${err.message}</td></tr>`;
    }
}

function renderSubjectsTable(subjects) {
    const tbody = document.getElementById('subjectsTableBody');
    if (!tbody) return;
    tbody.innerHTML = subjects.map(s => `
        <tr>
          <td class="px-4 py-3">${escapeHtml(s.subject_name || s.name || '')}</td>
          <td class="px-4 py-3"><span class="px-2 py-1 bg-light rounded text-sm text-muted">${escapeHtml(s.subject_code || s.code || '')}</span></td>
          <td class="px-4 py-3">${escapeHtml(s.description || '')}</td>
          <td class="px-4 py-3">${escapeHtml(s.assigned_class || '—')}</td>
          <td class="px-4 py-3">${escapeHtml(s.assigned_teacher || '—')}</td>
          <td class="px-4 py-3">${escapeHtml(s.status || 'Active')}</td>
          <td class="px-4 py-3">
            <button class="btn btn-sm btn-outline-primary me-2" onclick="editSubject(${s.subject_id})">Edit</button>
            <button class="btn btn-sm btn-outline-danger" onclick="deleteSubject(${s.subject_id})">Delete</button>
          </td>
        </tr>
    `).join('');
}

// Tab 3: Academic Year
async function fetchAcademicYearConfig() {
    try {
        const { data, error } = await window.supabaseClient
            .from('academic_years')
            .select('*')
            .order('academic_year_id', { ascending: false });

        if (error) {
            console.warn('academic years fetch:', error.message);
            return;
        }

        const tbody = document.getElementById('academicYearsTableBody');
        if (tbody) {
            if (!data || data.length === 0) {
                tbody.innerHTML = '<tr><td colspan="5" class="text-center text-muted">No academic years saved yet</td></tr>';
            } else {
                tbody.innerHTML = data.map(y => `
                    <tr data-year-id="${y.academic_year_id}">
                        <td><strong>${escapeHtml(y.year_name || '')}</strong></td>
                        <td>${y.start_date ? y.start_date.split('T')[0] : '-'}</td>
                        <td>${y.end_date ? y.end_date.split('T')[0] : '-'}</td>
                        <td><span class="badge ${y.status === 'Active' ? 'bg-success' : 'bg-secondary'}">${y.status || 'N/A'}</span></td>
                        <td>
                            <button class="btn btn-sm btn-outline-primary me-1" onclick="editAcademicYear(${y.academic_year_id})"><i class="bi bi-pencil"></i></button>
                            <button class="btn btn-sm btn-outline-danger" onclick="deleteAcademicYear(${y.academic_year_id})"><i class="bi bi-trash"></i></button>
                        </td>
                    </tr>
                `).join('');
            }
        }

        // Fill form with the latest year
        const latest = data?.[0];
        if (latest) {
            document.getElementById('yearInput').value = latest.year_name || '';
            document.getElementById('startDateInput').value = latest.start_date ? latest.start_date.split('T')[0] : '';
            document.getElementById('endDateInput').value = latest.end_date ? latest.end_date.split('T')[0] : '';
        }
    } catch (err) {
        console.error('fetchAcademicYearConfig', err);
    }
}

async function saveAcademicYearConfig() {
    const editId = document.getElementById('editYearId').value;
    const year = document.getElementById('yearInput').value.trim();
    const start = document.getElementById('startDateInput').value;
    const end = document.getElementById('endDateInput').value;
    if (!year) return alert('Academic Year required');
    try {
        const payload = {
            year_name: year,
            start_date: start || null,
            end_date: end || null,
            status: 'Active'
        };

        let error;
        if (editId) {
            ({ error } = await window.supabaseClient.from('academic_years').update(payload).eq('academic_year_id', editId));
        } else {
            ({ error } = await window.supabaseClient.from('academic_years').insert([payload]));
        }

        if (error) throw error;
        document.getElementById('editYearId').value = '';
        document.getElementById('saveYearBtn').textContent = 'Save Academic Year Settings';
        await fetchAcademicYearConfig();
    } catch (err) {
        console.error('saveAcademicYearConfig', err);
        alert('Failed to save: ' + err.message);
    }
}

function editAcademicYear(id) {
    const yearRow = document.querySelector(`#academicYearsTableBody tr[data-year-id="${id}"]`);
    if (!yearRow) return;
    const cells = yearRow.querySelectorAll('td');
    document.getElementById('editYearId').value = id;
    document.getElementById('yearInput').value = cells[0].textContent.trim();
    document.getElementById('startDateInput').value = cells[1].textContent.trim() !== '-' ? cells[1].textContent.trim() : '';
    document.getElementById('endDateInput').value = cells[2].textContent.trim() !== '-' ? cells[2].textContent.trim() : '';
    document.getElementById('saveYearBtn').textContent = 'Update Academic Year';
}

async function deleteAcademicYear(id) {
    if (!confirm('Delete this academic year?')) return;
    try {
        const { error } = await window.supabaseClient.from('academic_years').delete().eq('academic_year_id', id);
        if (error) throw error;
        await fetchAcademicYearConfig();
    } catch (err) {
        alert('Delete failed: ' + err.message);
    }
}

let editingGradeId = null;

function openGradeModal(gradeData) {
    const modal = new bootstrap.Modal(document.getElementById('gradeModal'));
    if (gradeData) {
        editingGradeId = gradeData.grading_id;
        document.getElementById('gradeInput').value = gradeData.grade || '';
        document.getElementById('gradeMinScore').value = gradeData.min_score || '';
        document.getElementById('gradeMaxScore').value = gradeData.max_score || '';
        document.getElementById('gradeGpa').value = gradeData.gpa || '';
        document.getElementById('gradeDescription').value = gradeData.description || '';
        document.getElementById('gradeModalLabel').textContent = 'Edit Grade';
        document.getElementById('saveGradeBtn').textContent = 'Update Grade';
    } else {
        editingGradeId = null;
        document.getElementById('gradeForm').reset();
        document.getElementById('gradeModalLabel').textContent = 'Add Grade';
        document.getElementById('saveGradeBtn').textContent = 'Add Grade';
    }
    modal.show();
}

async function saveGrade() {
    const grade = document.getElementById('gradeInput').value.trim();
    const min_score = parseInt(document.getElementById('gradeMinScore').value);
    const max_score = parseInt(document.getElementById('gradeMaxScore').value);
    const gpa = parseFloat(document.getElementById('gradeGpa').value);
    const description = document.getElementById('gradeDescription').value.trim();

    if (!grade || isNaN(min_score) || isNaN(max_score) || isNaN(gpa)) {
        return alert('Grade, Min Score, Max Score, and GPA are required.');
    }

    let error;
    if (editingGradeId) {
        const res = await window.supabaseClient.from('grading_system').update({ grade, min_score, max_score, gpa, description }).eq('grading_id', editingGradeId);
        error = res.error;
    } else {
        const res = await window.supabaseClient.from('grading_system').insert([{ grade, min_score, max_score, gpa, description }]);
        error = res.error;
    }

    if (error) return alert('Error: ' + error.message);

    editingGradeId = null;
    bootstrap.Modal.getInstance(document.getElementById('gradeModal')).hide();
    fetchGradingSystemAndRender();
}

async function deleteGrade(id) {
    if (!confirm('Delete this grade entry?')) return;
    const { error } = await window.supabaseClient.from('grading_system').delete().eq('grading_id', id);
    if (error) alert('Error: ' + error.message);
    else fetchGradingSystemAndRender();
}

 async function fetchGradingSystemAndRender() {
    const tbody = document.getElementById('gradingTableBody');
    if (!tbody) return;
    tbody.innerHTML = '<tr><td colspan="6" class="p-4 text-center text-gray-500">Loading grading system...</td></tr>';
    try {
        const { data, error } = await window.supabaseClient.from('grading_system').select('*').order('min_score', { ascending: false });
        if (error) throw error;
        if (!data || data.length === 0) {
            tbody.innerHTML = '<tr><td colspan="6" class="p-4 text-center text-gray-500">No grading data</td></tr>';
            return;
        }
        tbody.innerHTML = data.map(g => `
            <tr>
              <td class="px-4 py-3"><span class="font-semibold px-2 py-1 bg-gray-100 rounded">${escapeHtml(g.grade)}</span></td>
              <td class="px-4 py-3">${g.min_score}%</td>
              <td class="px-4 py-3">${g.max_score}%</td>
              <td class="px-4 py-3">${g.gpa}</td>
              <td class="px-4 py-3">${escapeHtml(g.description || '')}</td>
              <td class="px-4 py-3">
                <button class="btn btn-sm btn-outline-primary me-1" onclick="openGradeModal({grading_id:${g.grading_id},grade:'${escapeHtml(g.grade)}',min_score:${g.min_score},max_score:${g.max_score},gpa:${g.gpa},description:'${escapeHtml(g.description || '')}'})"><i class="bi bi-pencil"></i></button>
                <button class="btn btn-sm btn-outline-danger" onclick="deleteGrade(${g.grading_id})"><i class="bi bi-trash"></i></button>
              </td>
            </tr>
        `).join('');
    } catch (err) {
        console.error('fetchGradingSystemAndRender', err);
        tbody.innerHTML = `<tr><td colspan="6" class="p-4 text-red-500">Failed to load grading system: ${err.message}</td></tr>`;
    }
}

 async function attachAcademicEventListeners() {
    const classModalEl = document.getElementById('classModal');
    const classModal = classModalEl ? new bootstrap.Modal(classModalEl) : null;
    window.classModalInstance = classModal;

    const addClassBtn = document.getElementById('addClassBtn');
    if (addClassBtn) addClassBtn.addEventListener('click', () => {
        editingClassId = null;
        document.getElementById('classNameInput').value = '';
        document.getElementById('classTeacherSelect').value = '';
        document.getElementById('classRoomInput').value = '';
        document.getElementById('classSectionInput').value = '';
        document.getElementById('classModalLabel').textContent = 'Add New Class';
        document.querySelector('#classForm button[type="submit"]').textContent = 'Add Class';
        if (classModal) classModal.show();
    });

    async function loadTeacherSelect() {
        const sel = document.getElementById('classTeacherSelect');
        if (!sel) return;
        const { data: teachers, error } = await window.supabaseClient
            .from('teachers')
            .select('teacher_id, teacher_code, qualification, specialization');
        if (error) return;
        sel.innerHTML = '<option value="">-- Select Teacher --</option>';
        (teachers || []).forEach(t => {
            const name = t.qualification || t.teacher_code || 'Unknown';
            const code = t.teacher_code ? `${t.teacher_code} - ` : '';
            const spec = t.specialization ? ` (${t.specialization})` : '';
            sel.innerHTML += `<option value="${t.teacher_id}">${escapeHtml(code + name + spec)}</option>`;
        });
    }
    await loadTeacherSelect();

    const classForm = document.getElementById('classForm');
    if (classForm) {
        classForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const name = document.getElementById('classNameInput').value.trim();
            if (!name) return alert('Class name is required.');
            const teacherId = document.getElementById('classTeacherSelect').value || null;
            const room = document.getElementById('classRoomInput').value.trim();
            const sectionNames = document.getElementById('classSectionInput').value.trim();

            let error, classId;
            if (editingClassId) {
                const res = await window.supabaseClient
                    .from('classes')
                    .update({ class_name: name, teacher_id: teacherId })
                    .eq('class_id', editingClassId);
                error = res.error;
                classId = editingClassId;
            } else {
                const res = await window.supabaseClient
                    .from('classes')
                    .insert([{ class_name: name, teacher_id: teacherId }])
                    .select();
                error = res.error;
                classId = res.data?.[0]?.class_id;
            }

            if (error) {
                alert('Failed to save class: ' + error.message);
                return;
            }

            if (classId) {
                const names = sectionNames.split(',').map(s => s.trim()).filter(Boolean);
                await window.supabaseClient.from('sections').delete().eq('class_id', classId);
                if (names.length) {
                    const { error: secErr } = await window.supabaseClient
                        .from('sections')
                        .insert(names.map(sn => ({ class_id: classId, section_name: sn, room_name: room || null })));
                    if (secErr) console.error('Failed to save sections', secErr);
                }
            }

            editingClassId = null;
            document.getElementById('classModalLabel').textContent = 'Add New Class';
            document.querySelector('#classForm button[type="submit"]').textContent = 'Add Class';
            if (classModal) classModal.hide();
            fetchClassesAndRender();
        });
    }

    if (classModalEl) {
        classModalEl.addEventListener('hidden.bs.modal', () => {
            editingClassId = null;
            document.getElementById('classModalLabel').textContent = 'Add New Class';
            document.querySelector('#classForm button[type="submit"]').textContent = 'Add Class';
        });
    }

    const addSubjectBtn = document.getElementById('addSubjectBtn');
    const addSubjectModalEl = document.getElementById('addSubjectModal');
    const addSubjectModal = addSubjectModalEl ? new bootstrap.Modal(addSubjectModalEl) : null;
    if (addSubjectBtn && addSubjectModal) {
    async function populateSubjectAssignmentDropdowns() {
        const classSel = document.getElementById('subjectClassSelect');
        const teacherSel = document.getElementById('subjectTeacherSelect');
        if (!classSel || !teacherSel) return;
        const [clsRes, teaRes] = await Promise.all([
            window.supabaseClient.from('classes').select('class_id, class_name').order('class_name'),
            window.supabaseClient.from('teachers').select('teacher_id, teacher_code, qualification')
        ]);
        classSel.innerHTML = '<option value="">-- Select Class (optional) --</option>';
        (clsRes.data || []).forEach(c => {
            classSel.innerHTML += `<option value="${c.class_id}">${escapeHtml(c.class_name)}</option>`;
        });
        teacherSel.innerHTML = '<option value="">-- Select Teacher (optional) --</option>';
        (teaRes.data || []).forEach(t => {
            const name = t.qualification || t.teacher_code || 'Unknown';
            teacherSel.innerHTML += `<option value="${t.teacher_id}">${escapeHtml(name)}</option>`;
        });
    }

        addSubjectBtn.addEventListener('click', async () => {
            document.getElementById('subjectNameInput').value = '';
            document.getElementById('subjectCodeInput').value = '';
            document.getElementById('subjectDescriptionInput').value = '';
            document.getElementById('subjectStatusSelect').value = 'Active';
            await populateSubjectAssignmentDropdowns();
            document.getElementById('subjectClassSelect').value = '';
            document.getElementById('subjectTeacherSelect').value = '';
            addSubjectModal.show();
        });
    }

    const addSubjectForm = document.getElementById('addSubjectForm');
    if (addSubjectForm) {
        addSubjectForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const name = document.getElementById('subjectNameInput').value.trim();
            if (!name) return alert('Subject name is required.');
            const code = document.getElementById('subjectCodeInput').value.trim();
            const description = document.getElementById('subjectDescriptionInput').value.trim();
            const status = document.getElementById('subjectStatusSelect').value;
            const assignClass = document.getElementById('subjectClassSelect').value;
            const assignTeacher = document.getElementById('subjectTeacherSelect').value;

            let error, subjectId;
            if (editingSubjectId) {
                const res = await window.supabaseClient.from('subjects').update({ subject_name: name, subject_code: code, description, status }).eq('subject_id', editingSubjectId);
                error = res.error;
                subjectId = editingSubjectId;
            } else {
                const res = await window.supabaseClient.from('subjects').insert([{ subject_name: name, subject_code: code, description, status }]).select();
                error = res.error;
                subjectId = res.data?.[0]?.subject_id;
            }

            if (error) {
                alert('Failed to save subject: ' + error.message);
            } else {
                if (subjectId) {
                    if (assignClass && assignTeacher) {
                        await window.supabaseClient.from('class_subjects').delete().eq('subject_id', subjectId);
                        await window.supabaseClient.from('class_subjects').insert(
                            { class_id: assignClass, subject_id: subjectId, teacher_id: assignTeacher }
                        );
                    } else {
                        await window.supabaseClient.from('class_subjects').delete().eq('subject_id', subjectId);
                    }
                }
                editingSubjectId = null;
                document.getElementById('addSubjectModalLabel').textContent = 'Add New Subject';
                document.querySelector('#addSubjectForm button[type="submit"]').textContent = 'Add Subject';
                if (addSubjectModal) addSubjectModal.hide();
                fetchSubjectsAndRender();
            }
        });
    }
    const addSubjectModalEl2 = document.getElementById('addSubjectModal');
    if (addSubjectModalEl2) {
        addSubjectModalEl2.addEventListener('hidden.bs.modal', () => {
            editingSubjectId = null;
            document.getElementById('addSubjectModalLabel').textContent = 'Add New Subject';
            document.querySelector('#addSubjectForm button[type="submit"]').textContent = 'Add Subject';
            document.getElementById('subjectClassSelect').value = '';
            document.getElementById('subjectTeacherSelect').value = '';
        });
    }

    const saveYearBtn = document.getElementById('saveYearBtn');
    if (saveYearBtn) saveYearBtn.addEventListener('click', (e) => { e.preventDefault(); saveAcademicYearConfig(); });

    const saveGradeBtn = document.getElementById('saveGradeBtn');
    if (saveGradeBtn) saveGradeBtn.addEventListener('click', saveGrade);

    const gradeForm = document.getElementById('gradeForm');
    if (gradeForm) gradeForm.addEventListener('submit', (e) => { e.preventDefault(); saveGrade(); });

    const gradeModalEl = document.getElementById('gradeModal');
    if (gradeModalEl) {
        gradeModalEl.addEventListener('hidden.bs.modal', () => {
            editingGradeId = null;
        });
    }
}
// admin academic settings finish

// admin exam management start
function initializeExamPage() {
     const examModalElement = document.getElementById('examModal');
    const examModal = examModalElement ? new bootstrap.Modal(examModalElement, { backdrop: 'static', keyboard: false }) : null;
    const examForm = document.getElementById('createExamForm');
    const examTitleInput = document.getElementById('examTitleInput');
    const examSubjectSelect = document.getElementById('examSubjectSelect');
    const examClassSelect = document.getElementById('examClassSelect');
    const examDateInput = document.getElementById('examDateInput');
    const examMaxMarksInput = document.getElementById('examMaxMarksInput');
    const examStatusSelect = document.getElementById('examStatusSelect');
    const openExamModalBtn = document.getElementById('openCreateExamBtn');
    const closeExamModalBtn = document.getElementById('closeCreateExamBtn');
    const cancelExamModalBtn = document.getElementById('cancelCreateExamBtn');

    async function fetchSubjects() {
        try {
            const { data, error } = await window.supabaseClient
                .from('subjects')
                .select('subject_id, subject_name')
                .order('subject_name', { ascending: true });

            if (error) {
                console.error('Failed to load subjects:', error);
                return [];
            }

            return data || [];
        } catch (error) {
            console.error('Unexpected error fetching subjects:', error);
            return [];
        }
    }

    async function fetchClasses() {
        try {
            const { data, error } = await window.supabaseClient
                .from('classes')
                .select('class_id, class_name')
                .order('class_name', { ascending: true });

            if (error) {
                console.error('Failed to load classes:', error);
                return [];
            }

            return data || [];
        } catch (error) {
            console.error('Unexpected error fetching classes:', error);
            return [];
        }
    }

    function populateSelect(selectElement, items, valueKey, labelKey, placeholderText) {
        if (!selectElement) return;
        selectElement.innerHTML = `<option value="">${placeholderText}</option>` +
            items.map((item) => {
                const value = item[valueKey];
                const label = item[labelKey];
                return `<option value="${value}">${label}</option>`;
            }).join('');
    }

    async function openExamModal(examData) {
        const subjects = await fetchSubjects();
        const classes = await fetchClasses();

        populateSelect(examSubjectSelect, subjects, 'subject_id', 'subject_name', 'Select subject');
        populateSelect(examClassSelect, classes, 'class_id', 'class_name', 'Select class');

        if (examData) {
            currentEditId = examData.exam_id;
            examTitleInput.value = examData.exam_name || '';
            examSubjectSelect.value = examData.subject_id || '';
            examClassSelect.value = examData.class_id || '';
            examDateInput.value = examData.start_date ? examData.start_date.split('T')[0] : '';
            examMaxMarksInput.value = examData.max_marks || '';
            examStatusSelect.value = examData.status || 'Draft';
            submitExamBtn.textContent = 'Update Exam';
        } else {
            currentEditId = null;
            examForm.reset();
            examStatusSelect.value = 'Draft';
            submitExamBtn.textContent = 'Create Exam';
        }

        if (examModal) {
            examModal.show();
        }
    }

    async function handleExamSubmit(event) {
        event.preventDefault();
        const examName = examTitleInput.value.trim();
        const subjectId = examSubjectSelect.value;
        const classId = examClassSelect.value;
        const examDate = examDateInput.value;
        const maxMarks = Number(examMaxMarksInput.value);
        const status = examStatusSelect.value || 'Draft';

        if (!examName || !subjectId || !classId || !examDate || Number.isNaN(maxMarks)) {
            alert('Please complete all fields before creating the exam.');
            return;
        }

        try {
            const payload = {
                exam_name: examName,
                subject_id: subjectId,
                class_id: classId,
                start_date: examDate,
                max_marks: maxMarks,
                status,
            };

            let error;
            if (currentEditId) {
                ({ error } = await window.supabaseClient.from('exams').update(payload).eq('exam_id', currentEditId));
            } else {
                ({ error } = await window.supabaseClient.from('exams').insert([payload]));
            }

            if (error) {
                console.error('Failed to save exam:', error);
                alert('Unable to save exam. Please try again.');
                return;
            }

            currentEditId = null;
            submitExamBtn.textContent = 'Create Exam';
            examForm.reset();
            examStatusSelect.value = 'Draft';
            if (examModal) examModal.hide();

            if (typeof window.refreshExamList === 'function') {
                await window.refreshExamList();
            } else if (typeof window.loadExams === 'function') {
                await window.loadExams();
            }
        } catch (error) {
            console.error('Unexpected error creating exam:', error);
            alert('An unexpected error occurred while creating the exam.');
        }
    }

    const submitExamBtn = document.getElementById('submitCreateExamBtn');
    const examsTableBody = document.getElementById('examsTableBody');
    const examsEmptyState = document.getElementById('examsEmptyState');
    const examsTableWrapper = document.getElementById('examsTableWrapper');
    const examCountSummary = document.getElementById('examCountSummary');

    let activeStatusFilter = 'All';
    let currentEditId = null;

    async function fetchExams() {
        let query = window.supabaseClient
            .from('exams')
            .select(`
                exam_id, exam_name, subject_id, class_id, start_date, max_marks, status,
                subjects ( subject_name ),
                classes ( class_name )
            `)
            .order('exam_id', { ascending: false });

        if (activeStatusFilter !== 'All') {
            query = query.eq('status', activeStatusFilter);
        }

        const { data, error } = await query;
        if (error) {
            console.error('Failed to fetch exams:', error);
            return [];
        }
        return data || [];
    }

    function renderExams(exams) {
        if (!examsTableBody || !examsEmptyState || !examsTableWrapper) return;

        if (exams.length === 0) {
            examsTableWrapper.classList.add('d-none');
            examsEmptyState.classList.remove('d-none');
            if (examCountSummary) examCountSummary.textContent = '0 exams loaded';
            return;
        }

        examsTableWrapper.classList.remove('d-none');
        examsEmptyState.classList.add('d-none');
        if (examCountSummary) examCountSummary.textContent = `${exams.length} exams loaded`;

        examsTableBody.innerHTML = exams.map(exam => `
            <tr>
                <td><strong>${escapeHtml(exam.exam_name)}</strong></td>
                <td>${escapeHtml(exam.subjects?.subject_name || 'N/A')}</td>
                <td>${escapeHtml(exam.classes?.class_name || 'N/A')}</td>
                <td>${exam.start_date ? exam.start_date.split('T')[0] : '-'}</td>
                <td>${exam.max_marks ?? '-'}</td>
                <td><span class="badge ${exam.status === 'Completed' ? 'bg-success' : exam.status === 'Scheduled' ? 'bg-primary' : 'bg-secondary'}">${exam.status || 'Draft'}</span></td>
                <td>
                    <button class="btn btn-sm btn-outline-primary me-1" onclick="editExam(${exam.exam_id})"><i class="bi bi-pencil"></i></button>
                    <button class="btn btn-sm btn-outline-danger" onclick="deleteExam(${exam.exam_id})"><i class="bi bi-trash"></i></button>
                </td>
            </tr>
        `).join('');
    }

    window.refreshExamList = async function () {
        const exams = await fetchExams();
        renderExams(exams);
        updateStatusCounts();
    };

    window.deleteExam = async function (id) {
        if (!confirm('Delete this exam?')) return;
        const { error } = await window.supabaseClient.from('exams').delete().eq('exam_id', id);
        if (error) { alert('Delete failed: ' + error.message); return; }
        window.refreshExamList();
    };

    window.editExam = async function (id) {
        const { data, error } = await window.supabaseClient.from('exams').select('*').eq('exam_id', id).single();
        if (error || !data) { alert('Exam not found'); return; }
        openExamModal(data);
    };

    async function updateStatusCounts() {
        const { data } = await window.supabaseClient.from('exams').select('status');
        if (!data) return;
        const counts = { All: data.length };
        data.forEach(e => { counts[e.status] = (counts[e.status] || 0) + 1; });
        ['All', 'Draft', 'Scheduled', 'Completed'].forEach(s => {
            const el = document.getElementById(`status${s}Count`);
            if (el) el.textContent = counts[s] || 0;
        });
    }

    if (openExamModalBtn) {
        openExamModalBtn.addEventListener('click', openExamModal);
    }
    if (closeExamModalBtn) {
        closeExamModalBtn.addEventListener('click', () => examModal?.hide());
    }
    if (cancelExamModalBtn) {
        cancelExamModalBtn.addEventListener('click', () => examModal?.hide());
    }
    if (examForm) {
        examForm.addEventListener('submit', handleExamSubmit);
    }
    if (submitExamBtn) {
        submitExamBtn.addEventListener('click', handleExamSubmit);
    }

    // Status filter buttons
    document.querySelectorAll('.status-pill').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.status-pill').forEach(b => {
                b.classList.remove('btn-dark');
                b.classList.add('btn-light', 'text-dark');
            });
            btn.classList.remove('btn-light', 'text-dark');
            btn.classList.add('btn-dark');
            activeStatusFilter = btn.dataset.status;
            window.refreshExamList();
        });
    });

    // Refresh button
    const refreshBtn = document.getElementById('refreshExamsBtn');
    if (refreshBtn) refreshBtn.addEventListener('click', () => window.refreshExamList());

    // Initial load
    window.refreshExamList();
}
// Timetable / Schedule Management — only init if elements exist on page
const timetableContainer = document.getElementById('timetable-container');
if (timetableContainer) {
        const sbClient = window.supabaseClient;

        const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
        
        const filterClass = document.getElementById('filter-class');
        const filterDay = document.getElementById('filter-day');
        const emptyState = document.getElementById('empty-state');
        const btnRefresh = document.getElementById('btn-refresh');
        
        const modal = document.getElementById('schedule-modal');
        const btnOpenModal = document.getElementById('btn-open-modal');
        const btnCloseModal = document.getElementById('btn-close-modal');
        const btnCancelModal = document.getElementById('btn-cancel-modal');
        const scheduleForm = document.getElementById('schedule-form');
        
        const formClass = document.getElementById('form-class');
        const formSubject = document.getElementById('form-subject');
        const formDay = document.getElementById('form-day');
        const formStart = document.getElementById('form-start');
        const formEnd = document.getElementById('form-end');
        const formRoom = document.getElementById('form-room');

        function initLucide() {
            if (window.lucide) {
                window.lucide.createIcons();
            }
        }

        initLucide();
        (async () => {
            await Promise.all([loadFilterDropdowns(), fetchTimetableData()]);
            setupEventListeners();
        })();

        async function loadFilterDropdowns() {
            try {
                const { data: classes, error: classErr } = await sbClient.from('classes').select('class_id, class_name').order('class_name');
                if (classErr) throw classErr;

                classes.forEach(cls => {
                    filterClass.insertAdjacentHTML('beforeend', `<option value="${cls.class_id}">${cls.class_name}</option>`);
                    formClass.insertAdjacentHTML('beforeend', `<option value="${cls.class_id}">${cls.class_name}</option>`);
                });

                const { data: mappings, error: mapErr } = await sbClient
                    .from('class_subjects')
                    .select(`
                        class_subject_id,
                        subjects ( subject_id, subject_name ),
                        teachers ( teacher_id, users ( full_name ) )
                    `);
                if (mapErr) throw mapErr;

                mappings.forEach(map => {
                    if (map.subjects) {
                        const subjectName = map.subjects.subject_name;
                        const teacherName = map.teachers?.users ? map.teachers.users.full_name : 'No Teacher';
                        formSubject.insertAdjacentHTML('beforeend', `<option value="${map.class_subject_id}">${subjectName} (${teacherName})</option>`);
                    }
                });
            } catch (error) {
                console.error("Initialization error:", error.message);
            }
        }

        async function fetchTimetableData() {
            try {
                const selectedClass = filterClass.value;
                const selectedDay = filterDay.value;

                let query = sbClient
                    .from('schedules')
                    .select(`
                        id, day_of_week, start_time, end_time, room_name,
                        class_subjects!inner (
                            class_id,
                            classes ( class_name ),
                            subjects ( subject_name ),
                            teachers ( users ( full_name ) )
                        )
                    `);

                if (selectedClass !== 'all') query = query.eq('class_subjects.class_id', selectedClass);
                if (selectedDay !== 'all') query = query.eq('day_of_week', selectedDay);

                const { data: schedules, error } = await query.order('start_time', { ascending: true });
                if (error) throw error;

                renderTimetable(schedules);
            } catch (error) {
                console.error("Fetch error:", error.message);
            }
        }

        function renderTimetable(schedules) {
            timetableContainer.innerHTML = '';
            
            if (!schedules || schedules.length === 0) {
                timetableContainer.classList.add('hidden');
                emptyState.classList.remove('hidden');
                initLucide();
                return;
            }

            emptyState.classList.add('hidden');
            timetableContainer.classList.remove('hidden');

            const activeDayFilter = filterDay.value;
            const operationalDays = activeDayFilter === 'all' ? WEEKDAYS : [activeDayFilter];

            operationalDays.forEach(day => {
                const daySchedules = schedules.filter(s => s.day_of_week === day);
                if (daySchedules.length === 0 && activeDayFilter === 'all') return;

                let dayColumnHTML = `
                    <div class="bg-white rounded-xl border border-gray-200 shadow-sm flex flex-col overflow-hidden min-h-[300px]">
                        <div class="bg-gray-50 border-b border-gray-100 px-4 py-3 flex items-center justify-between">
                            <h4 class="font-semibold text-gray-800 text-sm tracking-wide">${day}</h4>
                            <span class="text-xs bg-gray-200 text-gray-600 font-bold px-2 py-0.5 rounded-full">${daySchedules.length}</span>
                        </div>
                        <div class="p-3 space-y-3 flex-1 overflow-y-auto">
                `;

                daySchedules.forEach(schedule => {
                    const classMapping = schedule.class_subjects;
                    const className = classMapping?.classes?.class_name || 'Unknown Class';
                    const subjectName = classMapping?.subjects?.subject_name || 'Unknown Subject';
                    const teacherUser = classMapping?.teachers?.users;
                    const teacherName = teacherUser ? teacherUser.full_name : 'Unassigned';
                    const formattedTime = formatTimeRange(schedule.start_time, schedule.end_time);

                    dayColumnHTML += `
                        <div class="group relative bg-gray-50 hover:bg-gray-100 border border-gray-100 rounded-lg p-3.5 transition shadow-xs">
                            <div class="absolute right-2 top-2 hidden group-hover:flex items-center gap-1.5 transition">
                                <button onclick="deleteScheduleItem('${schedule.id}')" class="p-1 rounded bg-white hover:bg-red-50 text-gray-400 hover:text-red-600 transition cursor-pointer border border-gray-100 shadow-xs">
                                    <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                                </button>
                            </div>
                            <span class="inline-block text-[10px] font-extrabold uppercase tracking-wide bg-black text-white px-1.5 py-0.5 rounded mb-2">${className}</span>
                            <h5 class="font-bold text-gray-900 text-sm leading-tight mb-1">${subjectName}</h5>
                            <p class="text-xs font-medium text-gray-600 flex items-center gap-1.5 mb-1.5">
                                <i data-lucide="clock" class="w-3.5 h-3.5 text-gray-400"></i> ${formattedTime}
                            </p>
                            <div class="pt-2 border-t border-gray-200 flex flex-col gap-1 text-[11px] text-gray-500">
                                <div class="flex items-center gap-1.5">
                                    <i data-lucide="map-pin" class="w-3 h-3 text-gray-400"></i><span>${schedule.room_name || 'N/A'}</span>
                                </div>
                                <div class="flex items-center gap-1.5">
                                    <i data-lucide="user" class="w-3 h-3 text-gray-400"></i><span class="truncate font-medium">${teacherName}</span>
                                </div>
                            </div>
                        </div>
                    `;
                });

                dayColumnHTML += `</div></div>`;
                timetableContainer.insertAdjacentHTML('beforeend', dayColumnHTML);
            });

            initLucide();
        }

        async function handleAddSchedule(e) {
            e.preventDefault();
            try {
                const { error } = await sbClient
                    .from('schedules')
                    .insert([{ 
                        class_subject_id: formSubject.value, 
                        day_of_week: formDay.value, 
                        start_time: formStart.value, 
                        end_time: formEnd.value, 
                        room_name: formRoom.value 
                    }]);

                if (error) throw error;
                toggleModal(false);
                await fetchTimetableData();
            } catch (error) {
                console.error("Save error:", error.message);
            }
        }

        async function deleteScheduleItem(id) {
            if (!confirm("Are you sure?")) return;
            try {
                const { error } = await sbClient.from('schedules').delete().eq('id', id);
                if (error) throw error;
                await fetchTimetableData();
            } catch (error) {
                console.error("Delete error:", error.message);
            }
        }

        function toggleModal(show) {
            if (show) {
                modal.classList.remove('hidden');
            } else {
                modal.classList.add('hidden');
                scheduleForm.reset();
            }
        }

        function formatTimeRange(start, end) {
            const formatTime = (timeStr) => {
                if (!timeStr) return '';
                const [hours, minutes] = timeStr.split(':');
                let h = parseInt(hours, 10);
                const ampm = h >= 12 ? 'PM' : 'AM';
                h = h % 12 || 12;
                return `${h}:${minutes} ${ampm}`;
            };
            return `${formatTime(start)} - ${formatTime(end)}`;
        }

        function setupEventListeners() {
            filterClass.addEventListener('change', fetchTimetableData);
            filterDay.addEventListener('change', fetchTimetableData);
            btnRefresh.addEventListener('click', fetchTimetableData);
            btnOpenModal.addEventListener('click', () => toggleModal(true));
            btnCloseModal.addEventListener('click', () => toggleModal(false));
            btnCancelModal.addEventListener('click', () => toggleModal(false));
            scheduleForm.addEventListener('submit', handleAddSchedule);
            modal.addEventListener('click', (e) => { if (e.target === modal) toggleModal(false); });
        }
    }
// admin exam management finish

// admin announcements start
// ============================================================
// ANNOUNCEMENTS MANAGEMENT
// ============================================================
const announcementsTableBody = document.getElementById('announcements-table-body');
if (announcementsTableBody) {
    const sb = window.supabaseClient;
    let editingAnnouncementId = null;
    let bsModal = null;

    const annModalEl = document.getElementById('announcement-modal');
    const annForm = document.getElementById('announcement-form');
    const annTitle = document.getElementById('form-title');
    const annMessage = document.getElementById('form-message');
    const annTarget = document.getElementById('form-target');
    const annModalTitle = document.getElementById('modal-title');
    const annBtnOpen = document.getElementById('btn-open-modal');
    const annBtnRefresh = document.getElementById('btn-refresh');
    const annSearchInput = document.getElementById('search-input');
    const annFilterTarget = document.getElementById('filter-target');
    const annEmptyState = document.getElementById('empty-state');
    const annCount = document.getElementById('announcement-count');
    const submitBtn = document.getElementById('submit-announcement-btn');

    if (annModalEl) bsModal = new bootstrap.Modal(annModalEl);

    let roleMap = null;

    async function getRoleMap() {
        if (roleMap) return roleMap;
        const { data } = await sb.from('roles').select('role_id, role_name');
        roleMap = {};
        if (data) data.forEach(r => roleMap[r.role_id] = r.role_name);
        return roleMap;
    }

    async function loadAnnouncements() {
        const search = annSearchInput.value.toLowerCase();
        const target = annFilterTarget.value;
        const roles = await getRoleMap();

        const { data, error } = await sb
            .from('announcements')
            .select(`
                announcement_id,
                title,
                message,
                target_role,
                created_at,
                created_by,
                users (
                    full_name,
                    role_id
                )
            `)
            .order('created_at', { ascending: false });

        if (error) {
            console.error('Load announcements error:', error.message);
            return;
        }

        data.forEach(a => {
            if (a.users) {
                a.users.role_name = roles[a.users.role_id] || '';
            }
        });

        let filtered = data;

        if (search) {
            filtered = filtered.filter(a =>
                a.title.toLowerCase().includes(search) ||
                a.message.toLowerCase().includes(search)
            );
        }

        if (target !== 'all') {
            filtered = filtered.filter(a => a.target_role === target);
        }

        renderAnnouncementStats(data);
        renderAnnouncementTable(filtered);
    }

    function renderAnnouncementStats(data) {
        document.getElementById('stat-total').innerText = data.length;
        document.getElementById('stat-students').innerText = data.filter(a => a.target_role === 'Student' || a.target_role === 'All').length;
        document.getElementById('stat-teachers').innerText = data.filter(a => a.target_role === 'Teacher' || a.target_role === 'All').length;
        document.getElementById('stat-parents').innerText = data.filter(a => a.target_role === 'Parent' || a.target_role === 'All').length;
    }

    function targetBadgeHtml(label) {
        let cls = 'bg-secondary';
        if (label === 'Student' || label === 'Students') cls = 'bg-info';
        else if (label === 'Teacher' || label === 'Teachers') cls = 'bg-warning text-dark';
        else if (label === 'Parent' || label === 'Parents') cls = 'bg-success';
        else if (label === 'Everyone') cls = 'bg-dark';
        return `<span class="badge ${cls}">${label}</span>`;
    }

    function renderAnnouncementTable(list) {
        announcementsTableBody.innerHTML = '';

        if (!list.length) {
            annEmptyState.classList.remove('d-none');
            if (annCount) annCount.innerText = '0 announcements';
            return;
        }
        annEmptyState.classList.add('d-none');
        if (annCount) annCount.innerText = `${list.length} announcement${list.length !== 1 ? 's' : ''}`;

        list.forEach(a => {
            const createdBy = a.users ? a.users.full_name || 'Unknown' : 'Unknown';
            const roleName = a.users ? a.users.role_name || '' : '';
            const date = a.created_at ? new Date(a.created_at).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
            const targetLabel = a.target_role === 'All' ? 'Everyone' : a.target_role;

            const row = document.createElement('tr');
            row.innerHTML = `
                <td class="fw-medium">${escapeHtml(a.title)}</td>
                <td style="max-width:260px" class="text-muted text-truncate">${escapeHtml(a.message)}</td>
                <td>${targetBadgeHtml(targetLabel)}</td>
                <td class="text-muted small">${escapeHtml(createdBy)} ${roleName ? `<span class="text-secondary">(${escapeHtml(roleName)})</span>` : ''}</td>
                <td class="text-muted small text-nowrap">${date}</td>
                <td class="text-center text-nowrap">
                    <button class="btn btn-sm btn-outline-secondary border-0 me-1 edit-ann-btn" data-id="${a.announcement_id}" title="Edit">
                        <i class="bi bi-pencil"></i>
                    </button>
                    <button class="btn btn-sm btn-outline-danger border-0 delete-ann-btn" data-id="${a.announcement_id}" title="Delete">
                        <i class="bi bi-trash"></i>
                    </button>
                </td>
            `;

            row.querySelector('.edit-ann-btn').addEventListener('click', () => showAnnouncementModal(a));
            row.querySelector('.delete-ann-btn').addEventListener('click', () => deleteAnnouncement(a.announcement_id));

            announcementsTableBody.appendChild(row);
        });
    }

    function escapeHtml(text) {
        if (!text) return '';
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    function showAnnouncementModal(editData) {
        if (!bsModal) return;
        if (editData) {
            editingAnnouncementId = editData.announcement_id;
            annTitle.value = editData.title;
            annMessage.value = editData.message;
            annTarget.value = editData.target_role;
            annModalTitle.innerText = 'Edit Announcement';
            submitBtn.innerText = 'Update Announcement';
        } else {
            editingAnnouncementId = null;
            annForm.reset();
            annModalTitle.innerText = 'New Announcement';
            submitBtn.innerText = 'Save Announcement';
        }
        bsModal.show();
    }

    async function handleAnnouncementSubmit() {
        const title = annTitle.value.trim();
        const message = annMessage.value.trim();
        const target = annTarget.value;

        if (!title || !message) return;

        const user = JSON.parse(sessionStorage.getItem('user'));
        if (!user || !user.user_id) {
            alert('Session expired. Please login again.');
            return;
        }

        let query;

        if (editingAnnouncementId) {
            query = sb
                .from('announcements')
                .update({ title, message, target_role: target })
                .eq('announcement_id', editingAnnouncementId);
        } else {
            query = sb
                .from('announcements')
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

        bsModal.hide();
        loadAnnouncements();
    }

    async function deleteAnnouncement(id) {
        if (!confirm('Delete this announcement?')) return;

        const { error } = await sb
            .from('announcements')
            .delete()
            .eq('announcement_id', id);

        if (error) {
            alert(error.message);
            return;
        }

        loadAnnouncements();
    }

    annForm.addEventListener('submit', (e) => { e.preventDefault(); handleAnnouncementSubmit(); });
    submitBtn.addEventListener('click', () => handleAnnouncementSubmit());
    annBtnOpen.addEventListener('click', () => showAnnouncementModal(null));
    annBtnRefresh.addEventListener('click', loadAnnouncements);
    annSearchInput.addEventListener('input', loadAnnouncements);
    annFilterTarget.addEventListener('change', loadAnnouncements);

    loadAnnouncements();
}
// admin announcements finish

// admin system logs start
// ============================================================
// SYSTEM LOGS
// ============================================================
const systemLogsTableBody = document.getElementById('system-logs-table-body');
if (systemLogsTableBody) {
    const sb = window.supabaseClient;

    const searchInput = document.getElementById('search-input');
    const filterSeverity = document.getElementById('filter-severity');
    const filterCategory = document.getElementById('filter-category');
    const filterLimit = document.getElementById('filter-limit');
    const btnRefresh = document.getElementById('btn-refresh');
    const btnPrev = document.getElementById('btn-prev');
    const btnNext = document.getElementById('btn-next');
    const btnClearAll = document.getElementById('btn-clear-all');
    const emptyState = document.getElementById('empty-state');
    const paginationInfo = document.getElementById('pagination-info');
    const logCount = document.getElementById('log-count');

    let currentPage = 0;
    let totalCount = 0;
    let allCategories = new Set();

    async function loadLogs() {
        const search = searchInput.value.trim();
        const severity = filterSeverity.value;
        const category = filterCategory.value;
        const limit = parseInt(filterLimit.value) || 50;
        const offset = currentPage * limit;

        let query = sb
            .from('system_logs')
            .select('id, severity, timestamp, user_email, action, category', { count: 'exact' })
            .order('timestamp', { ascending: false })
            .range(offset, offset + limit - 1);

        if (severity !== 'all') {
            query = query.eq('severity', severity);
        }
        if (category !== 'all') {
            query = query.eq('category', category);
        }
        if (search) {
            query = query.or(`user_email.ilike.%${search}%,action.ilike.%${search}%`);
        }

        const { data, error, count } = await query;

        if (error) {
            console.error('Load logs error:', error.message);
            return;
        }

        totalCount = count || 0;
        renderLogs(data || []);
        updateStats();
        updatePagination();
    }

    let initialLoadDone = false;

    function renderLogs(logs) {
        systemLogsTableBody.innerHTML = '';

        if (!logs.length) {
            emptyState.classList.remove('d-none');
            logCount.innerText = '0 logs';
            return;
        }
        emptyState.classList.add('d-none');
        logCount.innerText = `${totalCount} log${totalCount !== 1 ? 's' : ''}`;

        logs.forEach(log => {
            const date = log.timestamp ? new Date(log.timestamp).toLocaleString() : '—';
            const sev = log.severity || 'Info';
            const badgeClass = sev === 'Error' ? 'danger' : sev === 'Warning' ? 'warning text-dark' : 'secondary';

            allCategories.add(log.category);

            const row = document.createElement('tr');
            row.innerHTML = `
                <td class="text-nowrap small text-muted">${date}</td>
                <td><span class="badge bg-${badgeClass}">${sev}</span></td>
                <td class="small">${escapeHtml(log.user_email || '—')}</td>
                <td class="small">${escapeHtml(log.action)}</td>
                <td><span class="badge bg-light text-dark">${escapeHtml(log.category || '—')}</span></td>
                <td class="text-center">
                    <button class="btn btn-sm btn-outline-danger border-0 delete-log-btn" data-id="${log.id}" title="Delete">
                        <i class="bi bi-x-lg"></i>
                    </button>
                </td>
            `;

            row.querySelector('.delete-log-btn').addEventListener('click', () => deleteLog(log.id));

            systemLogsTableBody.appendChild(row);
        });

        if (!initialLoadDone) {
            initialLoadDone = true;
            populateCategoryFilter();
        }
    }

    async function updateStats() {
        const { data, error } = await sb
            .from('system_logs')
            .select('severity');

        if (error) return;

        const total = data.length;
        const info = data.filter(l => l.severity === 'Info').length;
        const warning = data.filter(l => l.severity === 'Warning').length;
        const errorCount = data.filter(l => l.severity === 'Error').length;

        document.getElementById('stat-total').innerText = total;
        document.getElementById('stat-info').innerText = info;
        document.getElementById('stat-warning').innerText = warning;
        document.getElementById('stat-error').innerText = errorCount;
    }

    function updatePagination() {
        const limit = parseInt(filterLimit.value) || 50;
        const totalPages = Math.ceil(totalCount / limit) || 1;

        btnPrev.disabled = currentPage <= 0;
        btnNext.disabled = currentPage >= totalPages - 1;
        paginationInfo.innerText = `Page ${currentPage + 1} of ${totalPages}`;
    }

    async function deleteLog(id) {
        if (!confirm('Delete this log entry?')) return;

        const { error } = await sb
            .from('system_logs')
            .delete()
            .eq('id', id);

        if (error) {
            alert(error.message);
            return;
        }

        loadLogs();
    }

    async function clearAllLogs() {
        if (!confirm('Delete ALL system logs? This cannot be undone.')) return;
        if (!confirm('Are you sure? All activity history will be permanently removed.')) return;

        const { error } = await sb
            .from('system_logs')
            .delete()
            .neq('id', 0);

        if (error) {
            alert(error.message);
            return;
        }

        currentPage = 0;
        loadLogs();
    }

    function populateCategoryFilter() {
        const currentVal = filterCategory.value;
        const cats = Array.from(allCategories).filter(Boolean).sort();
        filterCategory.innerHTML = '<option value="all">All Categories</option>';
        cats.forEach(c => {
            const opt = document.createElement('option');
            opt.value = c;
            opt.textContent = c;
            filterCategory.appendChild(opt);
        });
        filterCategory.value = currentVal;
    }

    btnRefresh.addEventListener('click', () => { currentPage = 0; loadLogs(); });
    btnPrev.addEventListener('click', () => { if (currentPage > 0) { currentPage--; loadLogs(); } });
    btnNext.addEventListener('click', () => { currentPage++; loadLogs(); });
    btnClearAll.addEventListener('click', clearAllLogs);
    searchInput.addEventListener('input', () => { currentPage = 0; loadLogs(); });
    filterSeverity.addEventListener('change', () => { currentPage = 0; loadLogs(); });
    filterCategory.addEventListener('change', () => { currentPage = 0; loadLogs(); });
    filterLimit.addEventListener('change', () => { currentPage = 0; loadLogs(); });

    loadLogs();
}
// admin system logs finish

// admin students start
// ===========================
// STUDENTS PAGE
// ===========================
function initializeStudentsPage() {
    fetchStudentStats();
    fetchAndRenderStudents();
    attachStudentsEventListeners();
}

async function fetchStudentStats() {
    const { data } = await window.supabaseClient
        .from("students")
        .select("status");

    if (!data) return;
    document.getElementById("statTotal").innerText = data.length;
    document.getElementById("statStudying").innerText = data.filter(s => s.status === "Studying").length;
    document.getElementById("statGraduated").innerText = data.filter(s => s.status === "Graduated").length;
    document.getElementById("statInactive").innerText = data.filter(s => s.status === "Inactive").length;
}

let deleteTargetUserId = null;

async function fetchAndRenderStudents() {
    try {
        const searchTerm = document.getElementById("searchInput").value.toLowerCase();
        const statusFilter = document.getElementById("statusFilter").value;

        let { data: students, error } = await window.supabaseClient
            .from("students")
            .select(`
                student_id, user_id, status,
                users (user_id, full_name, email, phone, address),
                enrollments (class_id, classes (class_name))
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
            tbody.innerHTML = `<tr><td colspan="7" class="text-center text-muted py-4">No students found</td></tr>`;
            return;
        }

        students.forEach(s => {
            const classes = (s.enrollments || [])
                .map(e => e.classes?.class_name)
                .filter(Boolean);
            const classBadges = classes.length
                ? classes.map(c => `<span class="badge bg-light text-dark me-1">${c}</span>`).join("")
                : '<span class="text-muted">—</span>';

            tbody.innerHTML += `
                <tr>
                    <td>${s.users?.full_name || "-"}</td>
                    <td>${s.users?.email || "-"}</td>
                    <td>${s.users?.phone || "-"}</td>
                    <td>STU-${String(s.student_id).padStart(4, "0")}</td>
                    <td>${classBadges}</td>
                    <td><span class="badge bg-${s.status === "Studying" ? "success" : s.status === "Graduated" ? "primary" : "danger"}">${s.status}</span></td>
                    <td>
                        <button class="btn btn-sm btn-outline-primary me-1" onclick="openEditStudent(${s.student_id}, ${s.user_id})"><i class="bi bi-pencil"></i></button>
                        <button class="btn btn-sm btn-outline-info me-1" onclick="openParentLink(${s.student_id})" title="Manage Parents"><i class="bi bi-people"></i></button>
                        <button class="btn btn-sm btn-outline-danger" onclick="openDeleteStudent(${s.student_id}, ${s.user_id})"><i class="bi bi-trash"></i></button>
                    </td>
                </tr>
            `;
        });
    } catch (error) {
        console.error("Error loading students:", error);
    }
}

function attachStudentsEventListeners() {
    const searchInput = document.getElementById("searchInput");
    const statusFilter = document.getElementById("statusFilter");
    const saveBtn = document.getElementById("saveEditBtn");
    const confirmBtn = document.getElementById("confirmDeleteBtn");

    if (searchInput) {
        let timer;
        searchInput.addEventListener("input", () => {
            clearTimeout(timer);
            timer = setTimeout(fetchAndRenderStudents, 300);
        });
    }
    if (statusFilter) {
        statusFilter.addEventListener("change", fetchAndRenderStudents);
    }
    if (saveBtn) {
        saveBtn.addEventListener("click", saveEditStudent);
    }
    if (confirmBtn) {
        confirmBtn.addEventListener("click", confirmDeleteStudent);
    }
}

function openEditStudent(studentId, userId) {
    document.getElementById("editStudentId").value = studentId;
    document.getElementById("editUserId").value = userId;

    window.supabaseClient
        .from("students")
        .select(`
            student_id, status, user_id,
            users (user_id, full_name, email, phone, address)
        `)
        .eq("student_id", studentId)
        .single()
        .then(({ data, error }) => {
            if (error || !data) return;
            document.getElementById("editName").value = data.users?.full_name || "";
            document.getElementById("editEmail").value = data.users?.email || "";
            document.getElementById("editPhone").value = data.users?.phone || "";
            document.getElementById("editStatus").value = data.status || "Studying";
            document.getElementById("editAddress").value = data.users?.address || "";
            new bootstrap.Modal(document.getElementById("editStudentModal")).show();
        });
}

async function saveEditStudent() {
    const studentId = document.getElementById("editStudentId").value;
    const userId = document.getElementById("editUserId").value;
    const name = document.getElementById("editName").value.trim();
    const email = document.getElementById("editEmail").value.trim();
    const phone = document.getElementById("editPhone").value.trim();
    const status = document.getElementById("editStatus").value;
    const address = document.getElementById("editAddress").value.trim();

    if (!name || !email) {
        alert("Name and email are required");
        return;
    }

    const { error: userError } = await window.supabaseClient
        .from("users")
        .update({ full_name: name, email, phone, address })
        .eq("user_id", userId);

    if (userError) {
        alert("Error updating user: " + userError.message);
        return;
    }

    const { error: studentError } = await window.supabaseClient
        .from("students")
        .update({ status })
        .eq("student_id", studentId);

    if (studentError) {
        alert("Error updating student: " + studentError.message);
        return;
    }

    bootstrap.Modal.getInstance(document.getElementById("editStudentModal")).hide();
    fetchStudentStats();
    fetchAndRenderStudents();
    alert("Student updated successfully");
}

function openDeleteStudent(studentId, userId) {
    deleteTargetUserId = userId;
    new bootstrap.Modal(document.getElementById("deleteModal")).show();
}

async function confirmDeleteStudent() {
    if (!deleteTargetUserId) return;

    const uid = deleteTargetUserId;

    // 1️⃣ Find if a student record exists
    const { data: students } = await window.supabaseClient
        .from("students")
        .select("student_id")
        .eq("user_id", uid);

    const studentId = (students && students.length) ? students[0].student_id : null;

    // 2️⃣ Delete all student-related child records
    if (studentId) {
        const { data: enrollments } = await window.supabaseClient
            .from("enrollments")
            .select("enrollment_id")
            .eq("student_id", studentId);

        const enrollmentIds = (enrollments || []).map(e => e.enrollment_id);

        if (enrollmentIds.length) {
            await window.supabaseClient.from("enrollment_subjects").delete().in("enrollment_id", enrollmentIds);
            await window.supabaseClient.from("enrollments").delete().eq("student_id", studentId);
        }

        await Promise.all([
            window.supabaseClient.from("fee_payments").delete().eq("student_id", studentId),
            window.supabaseClient.from("attendance").delete().eq("student_id", studentId),
            window.supabaseClient.from("exam_results").delete().eq("student_id", studentId),
            window.supabaseClient.from("student_parents").delete().eq("student_id", studentId)
        ]);

        await window.supabaseClient.from("students").delete().eq("student_id", studentId);
    }

    // 3️⃣ Delete any other profiles referencing this user
    await Promise.all([
        window.supabaseClient.from("teachers").delete().eq("user_id", uid),
        window.supabaseClient.from("parents").delete().eq("user_id", uid)
    ]);

    // 4️⃣ Delete other records referencing this user
    await Promise.all([
        window.supabaseClient.from("announcements").delete().eq("created_by", uid),
        window.supabaseClient.from("system_logs").delete().eq("user_id", uid)
    ]);

    // 5️⃣ Delete the user — if FK still blocks it, mark inactive instead
    const { error: delError } = await window.supabaseClient
        .from("users")
        .delete()
        .eq("user_id", uid);

    if (delError) {
        // fallback: mark user as inactive instead of full delete
        await window.supabaseClient
            .from("users")
            .update({ status: "Inactive" })
            .eq("user_id", uid);
    }

    deleteTargetUserId = null;
    bootstrap.Modal.getInstance(document.getElementById("deleteModal")).hide();
    fetchStudentStats();
    fetchAndRenderStudents();
    alert("Student deleted successfully");
}

// =====================
// PARENT-STUDENT LINKING
// =====================
let _parentLinkStudentId = null;

async function openParentLink(studentId) {
    _parentLinkStudentId = studentId;
    document.getElementById("parentLinkStudentId").value = studentId;

    // Get student name
    const { data: stu } = await window.supabaseClient
        .from("students")
        .select("student_id, user_id")
        .eq("student_id", studentId)
        .single();
    let studentName = "Student #" + studentId;
    if (stu) {
        const { data: u } = await window.supabaseClient
            .from("users")
            .select("full_name")
            .eq("user_id", stu.user_id)
            .single();
        if (u) studentName = u.full_name;
    }
    document.getElementById("parentLinkStudentName").innerText = studentName;

    // Load parent select dropdown
    const { data: parentRole } = await window.supabaseClient
        .from("roles")
        .select("role_id")
        .ilike("role_name", "parent")
        .single();
    const parentRoleId = parentRole?.role_id || 5;
    const { data: parentUsers } = await window.supabaseClient
        .from("users")
        .select("user_id, full_name")
        .eq("role_id", parentRoleId)
        .eq("status", "Active");

    const select = document.getElementById("parentSelect");
    select.innerHTML = '<option value="">Select a parent...</option>';
    if (parentUsers) {
        parentUsers.forEach(p => {
            select.innerHTML += `<option value="${p.user_id}">${p.full_name}</option>`;
        });
    }

    // Load already linked parents
    await renderLinkedParents(studentId);

    new bootstrap.Modal(document.getElementById("parentLinkModal")).show();
}

async function renderLinkedParents(studentId) {
    const container = document.getElementById("linkedParentsList");

    // Get linked parent_ids
    const { data: links } = await window.supabaseClient
        .from("student_parents")
        .select("parent_id")
        .eq("student_id", studentId);

    if (!links || !links.length) {
        container.innerHTML = '<p class="text-muted small mb-0">No parents linked yet.</p>';
        return;
    }

    const parentIds = links.map(l => l.parent_id);
    const { data: parentRecords } = await window.supabaseClient
        .from("parents")
        .select("parent_id, user_id")
        .in("parent_id", parentIds);

    const userIds = (parentRecords || []).map(p => p.user_id).filter(Boolean);
    const { data: users } = await window.supabaseClient
        .from("users")
        .select("user_id, full_name, email")
        .in("user_id", userIds.length ? userIds : [0]);

    container.innerHTML = "";
    (users || []).forEach(u => {
        container.innerHTML += `
            <div class="d-flex justify-content-between align-items-center mb-2 p-2 border rounded">
                <div>
                    <strong>${u.full_name}</strong><br>
                    <small class="text-muted">${u.email || ""}</small>
                </div>
                <button class="btn btn-sm btn-outline-danger" onclick="unlinkParentFromStudent(${u.user_id})">
                    <i class="bi bi-x-lg"></i> Remove
                </button>
            </div>
        `;
    });
}

async function linkParentToStudent() {
    const studentId = parseInt(document.getElementById("parentLinkStudentId").value);
    const userId = parseInt(document.getElementById("parentSelect").value);

    if (!userId) { alert("Please select a parent."); return; }

    // Find parent_id from user_id
    const { data: parent } = await window.supabaseClient
        .from("parents")
        .select("parent_id")
        .eq("user_id", userId)
        .maybeSingle();

    if (!parent) { alert("Parent record not found for this user."); return; }

    // Check if already linked
    const { data: existing } = await window.supabaseClient
        .from("student_parents")
        .select("id")
        .eq("student_id", studentId)
        .eq("parent_id", parent.parent_id)
        .maybeSingle();

    if (existing) { alert("This parent is already linked."); return; }

    const { error } = await window.supabaseClient
        .from("student_parents")
        .insert({ student_id: studentId, parent_id: parent.parent_id });

    if (error) { alert("Error: " + error.message); return; }

    document.getElementById("parentSelect").value = "";
    await renderLinkedParents(studentId);
}
// admin parents finish
// admin students finish

// admin parents start
// ===================== PARENTS PAGE =====================
async function initializeParentsPage() {
    await loadParentsPage();
}

function openAddParentModal() {
    _editingParentUserId = null;
    document.getElementById("addParentForm").reset();
    document.getElementById("parentPassword").value = "default123";
    document.querySelector("#addParentModal .modal-title").textContent = "Add New Parent";
    document.querySelector("#addParentModal .btn-dark").textContent = "Add Parent";
    new bootstrap.Modal(document.getElementById("addParentModal")).show();
}

function openEditParentModal(p) {
    _editingParentUserId = p.user_id;
    document.querySelector("#addParentModal .modal-title").textContent = "Edit Parent";
    document.querySelector("#addParentModal .btn-dark").textContent = "Save Changes";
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

    const { data: parentRole } = await window.supabaseClient
        .from("roles")
        .select("role_id")
        .ilike("role_name", "parent")
        .single();
    const parentRoleId = parentRole?.role_id || 5;

    if (_editingParentUserId) {
        const userPayload = {
            full_name: fullName,
            email: email,
            phone: phone,
            username: username
        };
        if (password) userPayload.password = password;

        const { error: userError } = await window.supabaseClient
            .from("users")
            .update(userPayload)
            .eq("user_id", _editingParentUserId);

        if (userError) { alert("Error updating user: " + userError.message); return; }

        const { error: parentError } = await window.supabaseClient
            .from("parents")
            .update({ occupation: occupation || null, relationship: relationship || null })
            .eq("user_id", _editingParentUserId);

        if (parentError) { alert("Error updating parent: " + parentError.message); return; }

        _editingParentUserId = null;
        bootstrap.Modal.getInstance(document.getElementById("addParentModal")).hide();
        await loadParentsPage();
        alert("Parent updated successfully!");
    } else {
        const { data: newUser, error: userError } = await window.supabaseClient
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

        const { error: parentError } = await window.supabaseClient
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

let _allParentsData = [];
let _editingParentUserId = null;

async function loadParentsPage() {
    const { data: parentsUsers, error } = await window.supabaseClient
        .from("parents")
        .select(`
            parent_id,
            user_id,
            occupation,
            relationship,
            users (user_id, full_name, email, phone)
        `);

    if (error) { console.error(error); return; }

    const { data: links } = await window.supabaseClient
        .from("student_parents")
        .select("parent_id, student_id");

    const linkCountMap = {};
    (links || []).forEach(l => {
        linkCountMap[l.parent_id] = (linkCountMap[l.parent_id] || 0) + 1;
    });

    const parents = (parentsUsers || []).map(p => ({
        parent_id: p.parent_id,
        user_id: p.user_id,
        full_name: p.users?.full_name || "Unknown",
        email: p.users?.email || "",
        phone: p.users?.phone || "",
        occupation: p.occupation || "",
        relationship: p.relationship || "",
        childCount: linkCountMap[p.parent_id] || 0
    }));

    _allParentsData = parents;
    renderParentsTable(parents);

    const withChildren = parents.filter(p => p.childCount > 0).length;
    const totalLinks = parents.reduce((s, p) => s + p.childCount, 0);
    document.getElementById("statTotalParents").textContent = parents.length;
    document.getElementById("statWithChildren").textContent = withChildren;
    document.getElementById("statTotalLinks").textContent = totalLinks;

    document.getElementById("searchInput").addEventListener("input", function () {
        const q = this.value.toLowerCase();
        const filtered = _allParentsData.filter(p =>
            p.full_name.toLowerCase().includes(q) || p.email.toLowerCase().includes(q)
        );
        renderParentsTable(filtered);
    });
}

function renderParentsTable(parents) {
    const tbody = document.getElementById("parentsTableBody");
    if (!parents.length) {
        tbody.innerHTML = `<tr><td colspan="5" class="text-center text-muted py-4">No parents found.</td></tr>`;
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
                    <button class="btn btn-sm btn-outline-dark" onclick="openLinkChildren(${p.parent_id}, '${p.full_name.replace(/'/g, "\\'")}')" title="Manage Children">
                        <i class="bi bi-people"></i>
                    </button>
                    <button class="btn btn-sm btn-outline-primary" onclick='openEditParentModal(${JSON.stringify(p).replace(/'/g, "&#39;")})' title="Edit">
                        <i class="bi bi-pencil"></i>
                    </button>
                    <button class="btn btn-sm btn-outline-danger" onclick="deleteParent(${p.parent_id}, ${p.user_id})" title="Delete">
                        <i class="bi bi-trash"></i>
                    </button>
                </div>
            </td>
        </tr>
    `).join("");
}

async function openLinkChildren(parentId, parentName) {
    document.getElementById("linkParentId").value = parentId;
    document.getElementById("parentNameTitle").textContent = parentName;

    const { data: students } = await window.supabaseClient
        .from("students")
        .select("student_id, user_id")
        .order("student_id");

    const { data: studentUsers } = await window.supabaseClient
        .from("users")
        .select("user_id, full_name")
        .in("user_id", (students || []).map(s => s.user_id));

    const userMap = {};
    (studentUsers || []).forEach(u => userMap[u.user_id] = u.full_name);

    const { data: existingLinks } = await window.supabaseClient
        .from("student_parents")
        .select("student_id")
        .eq("parent_id", parentId);

    const linkedIds = new Set((existingLinks || []).map(l => l.student_id));
    const select = document.getElementById("studentSelect");
    select.innerHTML = '<option value="">Select a student...</option>';
    (students || []).forEach(s => {
        if (!linkedIds.has(s.student_id)) {
            const name = userMap[s.user_id] || `Student #${s.student_id}`;
            select.innerHTML += `<option value="${s.student_id}">${name}</option>`;
        }
    });

    await renderLinkedChildren(parentId);
    new bootstrap.Modal(document.getElementById("linkChildrenModal")).show();
}

async function renderLinkedChildren(parentId) {
    const { data: links } = await window.supabaseClient
        .from("student_parents")
        .select("student_id")
        .eq("parent_id", parentId);

    if (!links || !links.length) {
        document.getElementById("linkedChildrenList").innerHTML = '<p class="text-muted small mb-0">No children linked yet.</p>';
        return;
    }

    const { data: students } = await window.supabaseClient
        .from("students")
        .select("student_id, user_id")
        .in("student_id", links.map(l => l.student_id));

    const studentIds = (students || []).map(s => s.user_id);
    const { data: studentUsers } = studentIds.length
        ? await window.supabaseClient.from("users").select("user_id, full_name").in("user_id", studentIds)
        : { data: [] };

    const userMap = {};
    (studentUsers || []).forEach(u => userMap[u.user_id] = u.full_name);

    const html = (students || []).map(s => {
        const name = userMap[s.user_id] || `Student #${s.student_id}`;
        return `<div class="d-flex justify-content-between align-items-center mb-2 p-2 bg-light rounded">
            <span>${name}</span>
            <button class="btn btn-sm btn-outline-danger" onclick="unlinkChildFromParent(${s.student_id})"><i class="bi bi-x-lg"></i></button>
        </div>`;
    }).join("");

    document.getElementById("linkedChildrenList").innerHTML = html;
}

async function linkChildToParent() {
    const parentId = parseInt(document.getElementById("linkParentId").value);
    const studentId = parseInt(document.getElementById("studentSelect").value);
    if (!studentId) { alert("Please select a student."); return; }

    const { error } = await window.supabaseClient
        .from("student_parents")
        .insert({ parent_id: parentId, student_id: studentId });

    if (error) { alert("Error: " + error.message); return; }

    document.getElementById("studentSelect").value = "";
    await renderLinkedChildren(parentId);
    const modal = bootstrap.Modal.getInstance(document.getElementById("linkChildrenModal"));
    modal.hide();
    await loadParentsPage();
}

async function unlinkChildFromParent(studentId) {
    if (!confirm("Remove this child from this parent?")) return;
    const parentId = parseInt(document.getElementById("linkParentId").value);

    await window.supabaseClient
        .from("student_parents")
        .delete()
        .eq("parent_id", parentId)
        .eq("student_id", studentId);

    await renderLinkedChildren(parentId);
    const modal = bootstrap.Modal.getInstance(document.getElementById("linkChildrenModal"));
    modal.hide();
    await loadParentsPage();
}

async function deleteParent(parentId, userId) {
    if (!confirm("Delete this parent and their user account? This cannot be undone.")) return;

    await window.supabaseClient.from("student_parents").delete().eq("parent_id", parentId);
    await window.supabaseClient.from("parents").delete().eq("parent_id", parentId);
    await window.supabaseClient.from("users").delete().eq("user_id", userId);

    await loadParentsPage();
}

async function unlinkParentFromStudent(userId) {
    if (!confirm("Remove this parent from this student?")) return;

    const studentId = parseInt(document.getElementById("parentLinkStudentId").value);

    const { data: parent } = await window.supabaseClient
        .from("parents")
        .select("parent_id")
        .eq("user_id", userId)
        .maybeSingle();

    if (!parent) return;

    await window.supabaseClient
        .from("student_parents")
        .delete()
        .eq("student_id", studentId)
        .eq("parent_id", parent.parent_id);

    await renderLinkedParents(studentId);
}