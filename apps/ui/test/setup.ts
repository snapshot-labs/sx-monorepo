// ui-sdk's development warnings fail the test instead of only logging
(globalThis as { __UI_SDK_STRICT__?: boolean }).__UI_SDK_STRICT__ = true;
