PUBLIC = [
    "about",
    "calisthenics",
    "community",
    "athletes",
    "programs",
    "skills",
    "events",
    "reels",
    "shop",
    "locations",
    "faq",
    "contact",
    "privacy",
    "terms",
    "guidelines",
]
PRIVATE = [
    "performance-hub",
    "login",
    "forgot-password",
    "reset-password",
    "verify-otp",
    "account",
    "admin",
    "offline",
    "403",
    "500",
]
DETAIL = ["athletes", "programs", "skills", "events", "shop"]


ERROR_PAGES = ["403", "404", "500", "offline"]
BUILT_IN = set(PUBLIC + PRIVATE + ERROR_PAGES)
RESERVED = {
    "signup",
    "gallery",
    "join",
    "healthz",
    "readyz",
    "api",
    "health",
    "static",
    "assets",
    "media",
    "home",
}
