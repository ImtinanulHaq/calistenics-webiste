PUBLIC = [
    "about",
    "calisthenics",
    "community",
    "athletes",
    "programs",
    "skills",
    "events",
    "gallery",
    "reels",
    "shop",
    "join",
    "locations",
    "faq",
    "contact",
    "privacy",
    "terms",
    "guidelines",
]
PRIVATE = [
    "login",
    "signup",
    "forgot-password",
    "reset-password",
    "verify-otp",
    "account",
    "admin",
    "offline",
    "403",
    "500",
]
DETAIL = ["programs", "skills", "events", "shop"]


ERROR_PAGES = ["403", "404", "500", "offline"]
BUILT_IN = set(PUBLIC + PRIVATE + ERROR_PAGES)
RESERVED = {"healthz", "readyz", "api", "health", "static", "assets", "media", "home"}
