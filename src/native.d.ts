export {};
declare global {
  interface Window {
    astaraFiles?: {
      openSQL: () => Promise<{
        handle: string;
        name: string;
        sql: string;
        path: string;
      } | null>;
      saveSQL: (
        sql: string,
        name: string,
        handle?: string,
      ) => Promise<{ handle: string; name: string; path: string } | null>;
      openProject: () => Promise<{
        name: string;
        root: string;
        files: {
          handle: string;
          name: string;
          relative: string;
          path: string;
        }[];
      } | null>;
      readProjectFile: (
        handle: string,
      ) => Promise<{ handle: string; name: string; sql: string; path: string }>;
    };
  }
}
