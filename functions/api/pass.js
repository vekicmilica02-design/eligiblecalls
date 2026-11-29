import { handlePass } from "../../src/pass.js";

export const onRequestPost = (ctx) => handlePass({ request: ctx.request, env: ctx.env });
