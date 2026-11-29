# 伴读 bandu 运行镜像（wslc 构建，命令与 docker 等价）
#   wslc build -t bandu:0.1.1 -f Dockerfile .
#   wslc save -o bandu-0.1.1.tar bandu:0.1.1
FROM python:3.13.18-slim

WORKDIR /app

# 运行约定：日志不缓冲；依赖解析走 aliyun 镜像（与 pyproject 的 uv index 一致）
ENV PYTHONUNBUFFERED=1 \
    UV_INDEX_URL=https://mirrors.aliyun.com/pypi/simple/ \
    UV_NO_CACHE=1

# 依赖层先行（锁文件冻结，复现 .venv，代码改动不重装依赖）
COPY pyproject.toml uv.lock README.md ./
RUN pip install --no-cache-dir -i https://mirrors.aliyun.com/pypi/simple/ uv \
    && uv sync --frozen --no-dev --no-install-project

# 代码与资源：src（含 static 前端）+ graph（LadybugDB 学科图谱，
# knowledge.py 默认找 <仓库根>/graph/cn-math-taxonomy.lbdb，即 /app/graph/…）
COPY src ./src
COPY graph ./graph
RUN uv sync --frozen --no-dev

EXPOSE 8000

# 容器内必须监听 0.0.0.0；Key 运行时注入，不进镜像：
#   wslc run -e TOKEN_PLAN_API_KEY=… -p 8000:8000 bandu:0.1.1
CMD ["/app/.venv/bin/bandu", "--host", "0.0.0.0", "--port", "8000"]
