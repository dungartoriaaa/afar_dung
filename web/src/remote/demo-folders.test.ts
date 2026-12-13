import { describe, expect, it } from "vitest";

import { demoClosed, demoFolder, demoFolders } from "./demo-folders";

describe("the demo computer's folders", () => {
  it("starts at the home folder and the folder projects are made in", () => {
    expect(demoFolders().places.map(p => p.folder)).toEqual(["~", "~/code"]);
  });

  it("lists a folder by name, with the way up, and opens only where a real computer would", () => {
    const home = demoFolders("/home/dev");
    // A real computer opens the home folder with no window, after the trust question.
    expect([home.folder, home.parent, home.canOpen]).toEqual(["~", "/home", true]);
    expect(home.folders.map(f => f.name)).toEqual(["code", "Documents", "Downloads"]);
    const shop = demoFolders("/home/dev/code/shop");
    expect([shop.folder, shop.isTrusted, shop.canOpen, shop.folders[0]]).toEqual(["~/code/shop", true, true, { name: "api", path: "/home/dev/code/shop/api" }]);
    const root = demoFolders("/");
    expect([root.parent, root.canOpen, root.folders[0]]).toEqual([undefined, false, { name: "home", path: "/home" }]);
  });

  it("has a folder that cannot be read, and refuses a root or the home folder", () => {
    expect(demoFolders("/srv")).toMatchObject({ status: "unreadable", parent: "/", folders: [] });
    expect([demoClosed("/"), demoClosed("/home/dev"), demoClosed("/home/dev/code")]).toEqual(["root", "home-folder", undefined]);
    expect(demoFolder("/home/dev/Documents/notes")).toEqual({ path: "/home/dev/Documents/notes", folder: "~/Documents/notes", name: "notes", isTrusted: false });
  });
});
