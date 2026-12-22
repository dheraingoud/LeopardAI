// Local development runs without a login as this one user. Production builds always require sign-in.
export const BYPASS_CLERK = process.env.NODE_ENV === "development";
export const DEV_USER_ID = "leopard-dev-test-user-0001";
