import type { Skin } from "./service-types";
import { getService } from "./services";

/** Lessons and tours write `{ec2}` instead of a name, so the text always matches the board: "EC2" or "Linux server". */
export const withNames = (text: string, skin: Skin): string => text.replace(/\{([a-z0-9-]+)\}/g, (_, id: string) => getService(id)[skin].short);
