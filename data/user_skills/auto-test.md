---
id: auto-test
name: ai-auto-test
agent: reviewer
description: Use when generating, repairing, reviewing, executing, or reporting Java tests for Maven/Gradle projects, including branch-diff testing, JUnit/Mockito/MockMvc, Entity/DTO/VO conversion chains, deep dependencies, static/async calls, Feign/RPC/HTTP/Redis/DB boundaries, and Chinese test reports.
---

# AI 自动测试（Java 专用）

## 目标

针对 Java 项目生成、修复和分析自动化测试，优先关注 JUnit 单元测试。默认以变更代码为入口，结合源码、调用链、已有测试和稳定 fixture 识别业务语义、上下游影响和回归范围。

本 skill 面向 Java 项目。优先适配 Maven/Gradle、JUnit 4/5、Mockito、AssertJ、Spring Boot、Spring MVC `MockMvc`
、Feign/RPC/HTTP/Redis/DB 等常见 Java 服务端测试场景。

## 核心约束：发现 bug 必须以失败用例体现（最高优先级，覆盖全文）

**设计即定向失败**：设计/生成用例时，断言必须编码"正确契约/规格行为"——先按业务规则确定正确预期，再断言；**禁止先运行代码、再用实际输出倒推断言
**。针对疑似 bug 的变更点，必须设计"代码有 bug 则该用例 FAIL、代码正确才 PASS"的用例，而不是把"命中 bug 的输入"也当作成功用例放过。

**失败用例必须如实展示为 FAIL**：测试执行后，凡因业务逻辑与正确契约不符而失败的用例（AssertionError、行为反转、NPE、越界等真实/疑似缺陷），
**必须以 FAIL 结果计入报告和 `test_cases.failed`，拉低 `pass_rate`**。禁止把发现 bug 的用例记为 PASS、SKIP，或从报告中隐去。

**禁止通过改测试消除 bug 失败**：BUG_CONFIRM / REGRESSION 类失败是缺陷证据，**只能通过修复被测源码消除，不允许通过修改断言预期值、弱化断言、删除用例、转
SKIP 等方式让它变绿**。本 skill 默认不改源码，因此此类失败应保留为 FAIL。只有堆栈指向测试脚手架（fixture 缺字段、mock 签名错、缺
test 依赖、编译错误）的 SETUP_FAILURE 才允许修测试，且不得改动 BUG_CONFIRM 的断言。

**反 100% 规则**：若存在任何 BUG_CONFIRM / REGRESSION 失败用例，`passed` 必须严格小于 `total`，`pass_rate` 必须 <
100%，总体结论必须为 FAIL。**禁止出现"有 bug 失败用例但通过率 100%"的自相矛盾报告**。

## 工作流

严格遵循工作流要求和规则，完整执行工作流所有流程，reference 按需加载，遇到说明需要的场景才读取相关 reference。

1. 识别 Java 测试环境：
    - **准备 token、模型和耗时采集（步骤 1 开始前必须执行）：** 读取
      `references/token-collection-rules.md`，按其中的步骤 1 记录 `LINE_START` 和 skill 触发时间。
    - 阅读 `pom.xml`、`build.gradle`、`src/test/java`、相邻 `*Test.java`。
    - 确认 JUnit 版本、Mockito/AssertJ/Spring Test 使用方式、测试命名和 fixture/builder 风格。
    - 优先复用已有测试基类、mock 工具、测试数据 builder、枚举和断言习惯。
    - 执行 Maven/Gradle 测试前必须读取 `references/maven-execution-rules.md`，按规则发现构建命令，禁止修改 `settings.xml`。
    - **探测 JaCoCo 状态：检查 `pom.xml` 是否已配置 `jacoco-maven-plugin`。**
        - 已配置：测试后使用 `mvn test jacoco:report -pl <module>` 生成报告。
        - 未配置：测试后使用 CLI 方式 `mvn org.jacoco:jacoco-maven-plugin:0.8.12:prepare-agent test -pl <module>` 采集覆盖率。
        - 无论哪种方式，都不修改 `pom.xml`、`settings.xml` 或任何项目配置文件。
        - 覆盖率按模块独立采集，预期失败（BUG 确认测试）不阻止采集，详见步骤 5b。

   **1a. 计算报告文件名（必须执行）：**
   - 获取当前分支名：`BRANCH=$(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo "unknown")`
   - 生成安全分支名（将 `/` 替换为 `-`）：`SAFE_BRANCH=$(echo "$BRANCH" | tr '/' '-')`
   - 后续步骤中 Markdown 报告固定使用 `ai-test/reports/<safe-branch>.md`，统计 JSON 使用
   `ai-test/reports/latest.json`。
   - 示例：分支 `feature/login` → `feature-login.md`。

2. 分析变更：

   **2.0 确定 diff 基线（必须先执行）：**
    - 默认对比远端 master 分支：执行 `git diff origin/master...HEAD`。
    - 若远端 `origin/master` 不存在，依次回退到 `master...HEAD`、`main...HEAD`。
    - 用户可通过参数显式指定基线（commit、branch、origin/branch）。
    - **只分析分支上已 commit 且未合并到 master 的变更**，不包含工作区未提交的修改（未跟踪文件、暂存区改动均不在分析范围内）。

   **2.0a 增量基线检测（自动执行，步骤 2.0 的子步骤）：**

   `ai-test/reports/<safe-branch>.md` 是当前分支是否完成过测试的唯一历史依据。不得扫描或解析`ai-test/reports/by-commit/*.json` 来推断增量基线。

    1. **获取当前分支信息：**
       ```bash
       CURRENT_BRANCH=$(git rev-parse --abbrev-ref HEAD)
       CURRENT_HEAD=$(git rev-parse HEAD)
       ```

    2. **读取当前分支报告：**
        - 报告路径为 `ai-test/reports/<safe-branch>.md`。
        - 文件不存在：表示当前分支没有完成过测试，直接使用全量模式，不再查找其他历史记录。
        - 文件存在：只读取第一行元数据注释，从 `commit_full: <40位完整SHA>` 提取 `LATEST_TESTED`；不要读取报告正文。

    3. **校验历史提交：**
        - `LATEST_TESTED` 必须是 40 位十六进制完整 SHA。
        - `LATEST_TESTED` 必须属于 `<默认基线>..HEAD` 且是 `HEAD` 的祖先。
        - 元数据缺失、格式错误、提交不存在或因 amend/rebase 已不在当前分支范围内时，直接使用全量模式。

    4. **确定 diff 基线和测试模式：**
        - **分支报告存在且历史提交校验通过：**
            * 若 `LATEST_TESTED` 等于 `CURRENT_HEAD`，提示当前 commit 已测过并默认跳过；用户可强制重跑。
            * 否则 diff 基线改为 `$LATEST_TESTED...HEAD`（只分析增量变更）
            * 测试模式 = `INCREMENTAL`（增量）
            * 增量基线 = `LATEST_TESTED` 的短 SHA
            * 在报告中标注"增量测试，基线为 <已测 commit short>"
        - **分支报告不存在或历史提交校验失败：**
            * 使用全量 diff `origin/master...HEAD`（首次测试）
            * 测试模式 = `FULL`（全量）
            * 增量基线 = 不适用
            * 在报告中标注"全量测试，基线为 origin/master"

    5. **用户显式指定基线时跳过增量检测：**
        - 若用户通过参数显式指定了基线（commit、branch、origin/branch），跳过增量检测，直接使用用户指定的基线。
        - 用户可通过 `--full` 参数强制全量测试，跳过增量检测。

    6. **边界情况处理：**
       | 边界情况 | 处理方式 |
       |---|---|
       | `<safe-branch>.md` 不存在 | 直接全量，不扫描 `by-commit` |
       | `commit_full` 等于当前 HEAD | 提示当前 commit 已测过，默认跳过 |
       | 元数据缺失或已 amend/rebase | 历史提交校验失败，自动回退到全量 |
       | 增量 diff 为空（无新变更） | 报告"无增量变更，跳过测试" |
       | 多模块场景 | 增量 diff 涉及哪些模块就只测哪些模块，未变更模块跳过 |
       | 用户显式指定 `--full` | 跳过增量检测，强制全量 |
       **2a. 输出变更点清单（必须执行，不可跳过）：**

   分析完分支 diff（以步骤 2.0 确定的实际范围为准）后，必须输出以下清单才能进入步骤 3。清单中的变更点数量必须 >= diff 中的
   hunks
   数量，每个 hunk 至少对应一个变更点。

   | 序号 | 变更文件 | 变更行号 | 变更类型 | 变更描述 | 风险等级 | 是否可自动测试 |
            |---|---|---|---|---|---|---|
   | 1 | Xxx.java | 122-125 | null判断移除 | 移除 ObjectUtil.isNull 导致 NPE | 🔴 高 | 是 |
   | 2 | Xxx.java | 217 | 数组索引+1 | childList.get(j+1) 可能越界 | 🔴 高 | 是（需 mock HTTP） |
   | 3 | Yyy.java | 74 | 条件反转 | !sign.equals(x) → sign.equals(x) | 🔴 BUG | 是（需 mock static） |

   **风险等级定义：**
    - 🔴 高：可能导致 NPE、数组越界、功能反转、数据错误、安全问题的变更；条件判断逻辑反转；参数透传中断
    - 🟡 中：语义变化、参数被硬编码替代、返回值结构变化、分页/计数逻辑变化、可能影响调用方但不会直接崩溃
    - 🟢 低：日志、注释、import 调整、纯重构（行为不变）、格式化

   如果某个 hunk 无法确定影响，标记为"待确认 🔴"（按高风险处理），不允许直接跳过。

