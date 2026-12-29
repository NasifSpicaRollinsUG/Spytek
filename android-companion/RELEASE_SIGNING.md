# Abbie release signing

The signed release workflow compares the SHA-256 certificate digest of each newly built APK against the most recently published Abbie APK before publishing an update. The extraction accepts the certificate digest label emitted by supported Android Build Tools versions while requiring a 64-character hexadecimal SHA-256 value. A genuine certificate mismatch remains a hard release blocker to preserve in-app update compatibility.
