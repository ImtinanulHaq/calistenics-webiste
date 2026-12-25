import re

from rest_framework.exceptions import ValidationError


def shortcode(url):
    match = re.fullmatch(
        r"https://(?:www\.)?instagram\.com/reel/([a-zA-Z0-9_-]{1,60})/?(?:\?[A-Za-z0-9_=&%-]+)?",
        url,
    )
    if not match:
        raise ValidationError("Use a public Instagram Reel URL.")
    return match[1]
