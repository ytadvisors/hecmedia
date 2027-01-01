import { createContext } from "react";

// One timestamp (ms) per page request. Server rendering runs several passes, so
// query variables built from a fresh clock on each pass may never settle.
const RequestTimeContext = createContext(null);

export default RequestTimeContext;
