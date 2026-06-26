document.addEventListener("DOMContentLoaded", () => {

  // ACTIVE MENU
  const currentPage = window.location.pathname.split("/").pop();

  document.querySelectorAll(".nav-link").forEach(link => {
    const linkPage = link.getAttribute("href");
    if (linkPage === currentPage) {
      link.classList.add("active");
    }
  });

  // SIDEBAR TOGGLE
  const sidebar = document.getElementById("sidebar");
  const sidebarToggle = document.getElementById("sidebarToggle");

  if (sidebarToggle && sidebar) {
    sidebarToggle.addEventListener("click", () => {
      sidebar.classList.toggle("collapsed");

      const icon = sidebarToggle.querySelector("i");
      if (icon) {
        icon.classList.toggle("bi-chevron-left");
        icon.classList.toggle("bi-chevron-right");
      }
    });
  }

  // DYNAMIC USER PROFILE + LOGOUT
  const user = JSON.parse(sessionStorage.getItem("user") || "{}");
  const userRole = sessionStorage.getItem("userRole") || "";
  const userEmail = user?.email || "";

  if (!userEmail) return;

  const initials = userEmail.substring(0, 2).toUpperCase();
  const roleDisplay = userRole.charAt(0).toUpperCase() + userRole.slice(1);

  const profileContainer = document.querySelector(".sidebar-footer > .d-flex");
  if (!profileContainer) return;

  profileContainer.classList.add("user-profile", "position-relative");
  profileContainer.innerHTML = `
    <div class="bg-secondary text-white rounded-circle p-2 me-2 user-avatar">${initials}</div>
    <div class="sidebar-text small flex-grow-1 user-info">
      <div class="fw-bold">${roleDisplay}</div>
      <div class="text-muted small">${userEmail}</div>
    </div>
    <button class="btn btn-sm btn-link text-danger p-0 ms-1 logout-reveal-btn" title="Logout">
      <i class="bi bi-box-arrow-right"></i>
    </button>
    <div class="logout-confirm d-none">
      <div class="logout-confirm-inner">
        <span class="small">Logout?</span>
        <button class="btn btn-danger btn-sm logout-yes">Yes</button>
        <button class="btn btn-outline-secondary btn-sm logout-no">No</button>
      </div>
    </div>
  `;

  // Click reveal button to show confirm
  profileContainer.querySelector(".logout-reveal-btn")?.addEventListener("click", (e) => {
    e.stopPropagation();
    const confirm = profileContainer.querySelector(".logout-confirm");
    confirm.classList.toggle("d-none");
  });

  // Confirm logout
  profileContainer.querySelector(".logout-yes")?.addEventListener("click", (e) => {
    e.stopPropagation();
    sessionStorage.clear();
    window.location.href = "../login/login.html";
  });

  // Cancel logout
  profileContainer.querySelector(".logout-no")?.addEventListener("click", (e) => {
    e.stopPropagation();
    profileContainer.querySelector(".logout-confirm").classList.add("d-none");
  });
});
