import datetime
import time
from datetime import timezone, timedelta
from typing import Optional

# Define supported timezones
TIMEZONES = {
    "UTC+7": timezone(timedelta(hours=7), name="UTC+7"),
    "UTC-5": timezone(timedelta(hours=-5), name="UTC-5"),
}

DEFAULT_TIMEZONE = "UTC+7"


def get_timezone(tz: str = DEFAULT_TIMEZONE) -> timezone:
    tz_key = tz.upper() if tz.startswith("UTC") else f"UTC{tz}"
    if tz_key not in TIMEZONES:
        raise ValueError(f"Unsupported timezone '{tz}'. Supported: {list(TIMEZONES.keys())}")
    return TIMEZONES[tz_key]


def get_timestamp(format_str: str = "%Y-%m-%d %H:%M:%S", tz: str = DEFAULT_TIMEZONE) -> str:
    """
    Generates a current timestamp string.

    Args:
        format_str (str): The format for the timestamp.
                           Defaults to 'YYYY-MM-DD HH:MM:SS'.
        tz (str): Timezone to use. Supports 'UTC+7' or 'UTC-5'. Defaults to 'UTC+7'.

    Returns:
        str: The formatted timestamp.
    """
    now = datetime.datetime.now(get_timezone(tz))
    return now.strftime(format_str)


def get_epoch_timestamp() -> float:
    """
    Returns the current Unix epoch timestamp.
    Note: Epoch is always UTC.

    Returns:
        float: Seconds since the epoch.
    """
    return time.time()


def get_iso_timestamp(tz: str = DEFAULT_TIMEZONE) -> str:
    """
    Returns the current timestamp in ISO 8601 format.

    Args:
        tz (str): Timezone to use. Supports 'UTC+7' or 'UTC-5'. Defaults to 'UTC+7'.

    Returns:
        str: ISO 8601 formatted timestamp.
    """
    now = datetime.datetime.now(get_timezone(tz))
    return now.isoformat()


if __name__ == "__main__":
    print("[SETUP MODE] Initializing timestamp_generator module...")
    print(f"[SETUP MODE] Supported Timezones: {', '.join(TIMEZONES.keys())}")
    for tz in TIMEZONES:
        print(f"[SETUP MODE] {tz} Current Standard Timestamp: {get_timestamp(tz=tz)}")
    print("[SETUP MODE] Setup mode configuration complete.")
    print("-" * 40)
    print("Project: this-project")
    for tz in TIMEZONES:
        print(f"Timezone: {tz}")
        print(f"  Standard ({tz}): {get_timestamp(tz=tz)}")
        print(f"  ISO ({tz}):      {get_iso_timestamp(tz=tz)}")
    print(f"Epoch (UTC): {get_epoch_timestamp()}")