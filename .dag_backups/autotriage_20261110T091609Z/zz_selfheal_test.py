# """Self-heal chain test - the import error that proves the auto-repair chain.

# This file was deliberately broken: the import of a module that does not exist
# made it raise ModuleNotFoundError at parse time and show up in
# GET /api/v2/importErrors. That was the trigger for the repair chain:

  # import_error_doctor (tier 1)  -> the provably-safe rules only; this one is
                                    # not one of them, so it is reported
  # auto_error_triage (tier 2)    -> opencode is asked for the corrected file,
                                    # the file is backed up, rewritten, and the
                                    # repair is only accepted when the import
                                    # error is actually gone from the API

# Repaired: the unresolvable import was removed, so the file now parses. The
# chain's trigger is therefore gone - re-break the file on purpose if the chain
# has to be exercised again.

# Safe mode (dag_discovery_safe_mode=True) skips files with no "airflow" text,
# so this file MUST mention airflow to be parsed at all.

# Delete after the chain is verified.
# """
# from airflow.sdk import dag  # noqa: F401
