const SUPABASE_URL =
    "https://jrzpeouogifcyndhcvml.supabase.co";

const SUPABASE_ANON_KEY =
    "sb_publishable_db-EEOOfLpGXBVq6Uu6veQ_Is58vu3f";

window.supabaseClient = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_ANON_KEY
);