document.addEventListener("DOMContentLoaded", () => {
  const loginForm = document.getElementById("loginForm");
  const alertDiv = document.getElementById("loginAlert");
  const submitBtn = document.querySelector("#loginForm button[type='submit']");

  if (!loginForm) return;

  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    // Basic client-side validation
    const email = document.getElementById("email").value.trim();
    const password = document.getElementById("password").value.trim();
    if (!email || !password) {
      alertDiv.innerHTML = `<div class="alert alert-warning">Please enter email and password.</div>`;
      return;
    }

    alertDiv.innerHTML = "";
    submitBtn.disabled = true;
    submitBtn.textContent = "Signing in...";

    // Check if Supabase client is ready
    if (!window.supabaseClient) {
      alertDiv.innerHTML = `<div class="alert alert-danger">Connection error. Please disable Tracking Prevention for this site or use a different browser.</div>`;
      submitBtn.disabled = false;
      submitBtn.textContent = "Sign In";
      return;
    }

    try {
      // Call the RPC function (bypasses RLS, no recursion)
      const { data, error } = await window.supabaseClient.rpc("login_user", {
        p_email: email,
        p_password: password,
      });

      if (error || !data) {
        console.error("Login error:", error);
        alertDiv.innerHTML = `<div class="alert alert-danger">Invalid Email or Password</div>`;
        submitBtn.disabled = false;
        submitBtn.textContent = "Sign In";
        return;
      }

      if (data.error) {
        alertDiv.innerHTML = `<div class="alert alert-danger">${data.error}</div>`;
        submitBtn.disabled = false;
        submitBtn.textContent = "Sign In";
        return;
      }

      const roleName = data.role_name?.toLowerCase();

      // Build user object for localStorage (backward compat with dashboards)
      const userData = {
        user_id: data.user_id,
        email: data.email,
        role_id: data.role_id,
        roles: { role_name: roleName },
        full_name: data.full_name || data.email?.split('@')[0] || 'User',
      };

      sessionStorage.setItem("user", JSON.stringify(userData));
      sessionStorage.setItem("userId", String(data.user_id));
      if (roleName) {
        sessionStorage.setItem("userRole", roleName);
      }

      // Try to write a system log for this login (best-effort)
      try {
        if (window.supabaseClient) {
          await window.supabaseClient.from('system_logs').insert([
            {
              severity: 'Info',
              timestamp: new Date().toISOString(),
              user_email: data.email,
              action: 'User logged in',
              category: roleName || 'login',
              ip_address: null,
              details: null,
              user_id: data.user_id || null,
            },
          ]);
        }
      } catch (logErr) {
        console.warn('Failed to write system log for login:', logErr);
      }

      // Redirect by role
      if (roleName === "admin") {
        window.location.href = "../views_admin/index.html";
      } else if (roleName === "staff") {
        window.location.href = "../views_staffs/index.html";
      } else if (roleName === "teacher") {
        window.location.href = "../views_teachers/index.html";
      } else if (roleName === "student") {
        window.location.href = "../views_students/index.html";
      } else if (roleName === "parent") {
        window.location.href = "../views_parents/index.html";
      } else {
        alert("Access Denied! Your role is not authorized for this portal.");
      }

    } catch (err) {
      console.error(err);
      alertDiv.innerHTML = `<div class="alert alert-danger">System Error. Please try again.</div>`;
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "Sign In";
    }
  });
});
