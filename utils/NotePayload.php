<?php

namespace Utils;

use Framework\Exceptions\ValidationException;

/**
 * 记事接口的入参校验与出参格式化（refinements-v0.1.3 R8）
 *
 * 与 TodoPayload 同一模式：新增 / 更新 / 删除三个写端点共用同一份校验与出参
 * 白名单，避免出现「新增校验了长度、更新忘了校验」这类不一致。
 *
 * 错误口径：记事属于普通用户态接口，统一抛 ValidationException(..., 400) +
 * 普通中文 message，不使用 Skill 体系才有的 [SL-XXX-NNNN] 错误码。
 */
class NotePayload
{
	/** 标题长度上限（超过一律 400；标题为空时由内容首行自动派生并截断到本值） */
	private const MAX_TITLE_LENGTH = 100;

	/** 内容长度上限（按字符数，与前端计数口径一致） */
	private const MAX_CONTENT_LENGTH = 5000;

	/**
	 * 解析内容：trim 后非空，且按字符数（不是字节数）不超过 5000
	 *
	 * 用 mb_strlen 而非 strlen：中文三个字节，按字节算会把 1666 个汉字判成超长，
	 * 与前端字符计数口径不一致。
	 */
	public static function parseContent($raw): string
	{
		if (null === $raw) {
			throw new ValidationException('随手记内容不能为空', 400);
		}

		if (!is_string($raw)) {
			throw new ValidationException('随手记内容格式不正确，必须为字符串', 400);
		}

		$content = trim($raw);

		if ('' === $content) {
			throw new ValidationException('随手记内容不能为空', 400);
		}

		if (mb_strlen($content, 'UTF-8') > self::MAX_CONTENT_LENGTH) {
			throw new ValidationException('随手记内容不能超过 ' . self::MAX_CONTENT_LENGTH . ' 个字符', 400);
		}

		return $content;
	}

	/**
	 * 解析标题：选填；为空时取内容首行（截断 100 字符）作为标题
	 *
	 * 标题与内容在列表 / 搜索里同样参与过滤，自动派生能避免「快速记录只填内容」
	 * 时列表出现一整排空标题。显式传入的标题超过 100 字符直接 400，不静默截断，
	 * 以免用户以为保存的是完整标题。
	 */
	public static function parseTitle($raw, string $content): string
	{
		if (null === $raw) {
			return self::deriveTitle($content);
		}

		if (!is_string($raw)) {
			throw new ValidationException('随手记标题格式不正确，必须为字符串', 400);
		}

		$title = trim($raw);

		if ('' === $title) {
			return self::deriveTitle($content);
		}

		if (mb_strlen($title, 'UTF-8') > self::MAX_TITLE_LENGTH) {
			throw new ValidationException('随手记标题不能超过 ' . self::MAX_TITLE_LENGTH . ' 个字符', 400);
		}

		return $title;
	}

	/**
	 * 解析记事 id（更新 / 删除共用）
	 *
	 * 口径与 TodoPayload::parseId 一致：格式非法与不存在按同一结果返回 400
	 * 「随手记不存在」，不额外暴露可以枚举 id 的信号。
	 */
	public static function parseId($raw): int
	{
		if (!is_int($raw) && !is_string($raw)) {
			throw new ValidationException('随手记不存在', 400);
		}

		$raw = trim((string)$raw);

		if ('' === $raw || !ctype_digit($raw) || (int)$raw <= 0) {
			throw new ValidationException('随手记不存在', 400);
		}

		return (int)$raw;
	}

	/**
	 * 取内容首行并截断到标题长度上限
	 *
	 * 兼容 \r\n / \r / \n 三种换行；按字符而非字节截断，避免把汉字切成半个。
	 */
	private static function deriveTitle(string $content): string
	{
		$lines = preg_split('/\r\n|\r|\n/', $content, 2);
		$firstLine = trim((string)($lines[0] ?? ''));

		return mb_substr($firstLine, 0, self::MAX_TITLE_LENGTH, 'UTF-8');
	}

	/**
	 * 记事行 → API 输出结构
	 *
	 * 白名单输出，与前端类型契约一一对应：id 转 int，其余字符串原样透传。
	 * created_at 保持服务端字符串（前端只截取前 16 位展示，不做时区换算）。
	 */
	public static function formatNote(array $row): array
	{
		return [
			'id' => (int)($row['id'] ?? 0),
			'title' => (string)($row['title'] ?? ''),
			'content' => (string)($row['content'] ?? ''),
			'created_at' => $row['created_at'] ?? null,
			'updated_at' => $row['updated_at'] ?? null,
		];
	}
}
