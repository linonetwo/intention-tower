use serde_json::{json, Value};

pub fn tool_list(has_webview: bool) -> Value {
    let files_schema = json!({
        "type": "object",
        "required": ["level.jsonld", "commands.jsonld"],
        "additionalProperties": { "type": "object" }
    });
    let project_schema = json!({
        "type": "object",
        "properties": { "files": files_schema },
        "required": ["files"]
    });
    let mut tools = vec![
        json!({ "name": "health", "description": "检查服务器状态", "inputSchema": { "type": "object" } }),
        json!({ "name": "snapshot", "description": "获取完整 WorldState", "inputSchema": { "type": "object" } }),
        json!({ "name": "take_item", "description": "拿取同室无主工具，不装备，不推进时间，返回 WorldState", "inputSchema": {
            "type": "object", "properties": { "actor_id": { "type": "string" }, "item_id": { "type": "string" } }, "required": ["actor_id", "item_id"]
        }}),
        json!({ "name": "equip_item", "description": "左手装备本人持有的工具，null 表示卸下，不推进时间，返回 WorldState", "inputSchema": {
            "type": "object", "properties": { "actor_id": { "type": "string" }, "item_id": { "type": ["string", "null"] } }, "required": ["actor_id", "item_id"]
        }}),
        json!({ "name": "get_progress", "description": "获取关卡目标、完成状态与胜负结果", "inputSchema": { "type": "object" } }),
        json!({ "name": "tick", "description": "推进仿真", "inputSchema": {
            "type": "object", "properties": { "count": { "type": "integer" }, "dt": { "type": "number" } }
        }}),
        json!({ "name": "step_tick", "description": "暂停时单步推进仿真", "inputSchema": { "type": "object" } }),
        json!({ "name": "set_time_speed", "description": "设置仿真速度", "inputSchema": {
            "type": "object", "properties": { "speed": { "type": "integer", "minimum": 0, "maximum": 4 } }, "required": ["speed"]
        }}),
        json!({ "name": "set_paused", "description": "设置暂停状态", "inputSchema": {
            "type": "object", "properties": { "paused": { "type": "boolean" } }, "required": ["paused"]
        }}),
        json!({ "name": "move_character", "description": "平台上横向行走（delta_y必须为0，上下楼使用traverse_connector）", "inputSchema": {
            "type": "object", "properties": {
                "character_id": { "type": "string" },
                "delta_x": { "type": "number" },
                "delta_y": { "type": "number", "const": 0 }
            }, "required": ["character_id", "delta_x", "delta_y"]
        }}),
        json!({ "name": "traverse_connector", "description": "从附近楼梯/梯子端点上下楼", "inputSchema": {"type":"object", "properties":{"character_id":{"type":"string"},"connector_id":{"type":"string"}},"required":["character_id","connector_id"]}}),
        json!({ "name": "set_character_posture", "description": "站起或坐下（移动时自动站起）", "inputSchema": {"type":"object", "properties":{"character_id":{"type":"string"},"posture":{"type":"string","enum":["standing","sitting"]}},"required":["character_id","posture"]}}),
        json!({ "name": "check_project", "description": "校验工坊关卡文档，成功返回 true，不改变当前世界", "inputSchema": project_schema }),
        json!({ "name": "load_project", "description": "加载工坊关卡文档作为当前世界，返回完整 WorldState", "inputSchema": project_schema }),
        json!({ "name": "load_level", "description": "加载关卡", "inputSchema": {
            "type": "object", "properties": {
                "level_id": { "type": "string" },
                "sandbox": { "type": "boolean", "default": false, "description": "仅用于机制测试：保持仿真进行，不判定关卡胜负" }
            }, "required": ["level_id"]
        }}),
        json!({ "name": "execute_command", "description": "执行命令", "inputSchema": {
            "type": "object", "properties": {
                "command_id": { "type": "string" }, "actor_id": { "type": "string" }, "target_id": { "type": "string" }
            }, "required": ["command_id", "actor_id"]
        }}),
        json!({ "name": "list_commands", "description": "列出可用命令", "inputSchema": {
            "type": "object", "properties": { "actor_id": { "type": "string" }, "target_id": { "type": "string" } }, "required": ["actor_id"]
        }}),
        json!({ "name": "cancel_pending_command", "description": "取消排队中的命令", "inputSchema": {
            "type": "object", "properties": { "command_id": { "type": "string" }, "actor_id": { "type": "string" }, "target_id": { "type": ["string", "null"] } }, "required": ["command_id", "actor_id"]
        }}),
        json!({ "name": "restore_snapshot", "description": "恢复完整 WorldState，工坊关卡同时传入项目文档", "inputSchema": {
            "type": "object", "properties": { "world": { "type": "object" }, "files": files_schema }, "required": ["world"]
        }}),
        json!({ "name": "get_node_value", "description": "查询节点", "inputSchema": {
            "type": "object", "properties": { "character_id": { "type": "string" }, "schema_id": { "type": "string" } },
            "required": ["character_id", "schema_id"]
        }}),
        json!({ "name": "get_edges", "description": "查询边", "inputSchema": {
            "type": "object", "properties": { "character_id": { "type": "string" } }, "required": ["character_id"]
        }}),
        json!({ "name": "get_characters", "description": "列出角色", "inputSchema": { "type": "object" } }),
        json!({ "name": "get_items", "description": "列出物品", "inputSchema": { "type": "object" } }),
        json!({ "name": "get_event_log", "description": "获取事件日志", "inputSchema": {
            "type": "object", "properties": { "last_n": { "type": "integer" } }
        }}),
    ];

    if has_webview {
        tools.extend([
            json!({ "name": "take_snapshot", "description": "获取 DOM 快照（类 CDP）", "inputSchema": {
                "type": "object", "properties": { "limit": { "type": "integer", "default": 200 } }
            } }),
            json!({ "name": "take_screenshot", "description": "获取页面截图（base64 data URL）", "inputSchema": {
                "type": "object", "properties": {
                    "full_page": { "type": "boolean", "default": false },
                    "max_width": { "type": "integer", "default": 1280 },
                    "quality": { "type": "number", "default": 0.9 }
                }
            }}),
            json!({ "name": "evaluate_script", "description": "在 webview 执行 JS，并返回真实结果", "inputSchema": {
                "type": "object", "properties": { "script": { "type": "string" } }, "required": ["script"]
            }}),
            json!({ "name": "click_by_id", "description": "按 testid/aria/text 点击元素", "inputSchema": {
                "type": "object", "properties": { "id": { "type": "string" } }, "required": ["id"]
            }}),
            json!({ "name": "press_key", "description": "模拟键盘按键", "inputSchema": {
                "type": "object", "properties": { "key": { "type": "string" } }, "required": ["key"]
            }}),
            json!({ "name": "navigate", "description": "导航到指定 URL", "inputSchema": {
                "type": "object", "properties": { "url": { "type": "string" } }, "required": ["url"]
            }}),
            json!({ "name": "get_location", "description": "获取当前页面 URL", "inputSchema": { "type": "object" } }),
            json!({ "name": "wait_for_text", "description": "等待页面出现指定文本", "inputSchema": {
                "type": "object", "properties": {
                    "text": { "type": "string" },
                    "timeout_ms": { "type": "integer", "default": 5000 }
                }, "required": ["text"]
            }}),
            json!({ "name": "list_console_messages", "description": "读取页面 console 缓冲日志", "inputSchema": {
                "type": "object", "properties": { "limit": { "type": "integer", "default": 50 } }
            }}),
            json!({ "name": "list_network_requests", "description": "读取 fetch/xhr 请求日志", "inputSchema": {
                "type": "object", "properties": { "limit": { "type": "integer", "default": 50 } }
            }}),
            json!({ "name": "reload", "description": "刷新页面", "inputSchema": { "type": "object" } }),
            json!({ "name": "get_title", "description": "获取页面标题", "inputSchema": { "type": "object" } }),
            json!({ "name": "click", "description": "Chrome 风格别名（uid -> click_by_id）", "inputSchema": {
                "type": "object", "properties": { "uid": { "type": "string" } }, "required": ["uid"]
            }}),
        ]);
    }

    json!({ "tools": tools })
}
