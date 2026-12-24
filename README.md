# FoodPrint 2.0 · 私人全球美食与灵感地图

纯静态零构建前端（直接推送即可上线 GitHub Pages）+ **Supabase** 云端数据库，专为个人亲测收录的国内外 **餐厅 / 咖啡甜品 / 酒吧 / 景点** 打造。

## 5 分钟上线部署指南

### 第一步：初始化 Supabase 数据库（永久免费存数据）
1. 前往 [Supabase](https://supabase.com) 注册并创建一个免费项目（Region 选 Singapore 或 Tokyo，国内访问速度最好）。
2. 在左侧菜单进入 **SQL Editor** -> 点击 **New query** -> 将本项目的 `supabase_schema.sql` 全部内容粘贴进去并点击 **Run**。
3. 创建你唯一的管理员账号：
   - 左侧进入 **Authentication -> Users -> Add user -> Create new user**，输入你的邮箱和密码（勾选 Auto Confirm User）。
   - 建议顺手在 **Authentication -> Providers -> Email** 里关闭 `Allow new users to sign up`，这样全世界只有你本人能登录编辑，其他人打开网页只能只读浏览。
4. 获取 API 配置：
   - 左侧进入 **Project Settings -> API**，复制 `Project URL` 和 `anon public` key。

### 第二步：（可选）申请高德地图 Web 服务 Key（国内搜店自动定位）
1. 前往 [高德开放平台](https://lbs.amap.com) 注册个人开发者账号。
2. 进入「应用管理 -> 我的应用 -> 创建新应用 -> 添加 Key」，服务平台选择 **Web 服务**，复制生成的 Key。
   - 填上它后，国内搜店直接走高德 POI 并自动做坐标纠偏；海外搜店则内置免费的全球 Photon 接口，无需任何 Key。

### 第三步：填入 `config.js` 并部署到 GitHub Pages
1. 打开本项目根目录的 `config.js`，填入第一步和第二步拿到的值：
   ```js
   window.FOODPRINT_CONFIG = {
     SUPABASE_URL: "你的 Project URL",
     SUPABASE_ANON_KEY: "你的 anon public key",
     AMAP_WEB_KEY: "你的高德 Web 服务 Key（可选）"
   };
   ```
2. 在 GitHub 新建一个公开仓库（例如 `foodprint`），将本文件夹内所有文件（包含 `.github` 隐藏文件夹）推送到 `main` 分支。
3. 在仓库页面进入 **Settings -> Pages -> Build and deployment**，Source 选择 **Deploy from a branch**，分支选 `main` / `/ (root)`，点击 Save。
4. 等待约 1 分钟，访问 `https://<你的用户名>.github.io/foodprint/` 即可使用！在 iPhone Safari 里点击分享 ->「添加到主屏幕」，即可像原生 App 一样全屏运行。

### 第四步：开启 Supabase 自动防休眠（彻底告别停服丢数据）
Supabase 免费版 7 天无访问会自动暂停项目。本项目已内置 `.github/workflows/supabase-keepalive.yml` 定时保活脚本：
1. 进入你的 GitHub 仓库 **Settings -> Secrets and variables -> Actions -> New repository secret**。
2. 依次添加两个 Secret：
   - `SUPABASE_URL`：填你的 Project URL
   - `SUPABASE_ANON_KEY`：填你的 anon public key
3. 之后 GitHub Actions 会每 3 天自动免费 Ping 一次你的数据库，确保永久在线。
