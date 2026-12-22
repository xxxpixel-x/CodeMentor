"""在 while 行把 < 改成 <=，停 8 秒再改回来，然后运行本文件。"""


def lower_bound(items, target):
    left, right = 0, len(items)
    while left < right:
        mid = (left + right) // 2
        if items[mid] < target:
            left = mid + 1
        else:
            right = mid
    return left


if __name__ == "__main__":
    assert lower_bound([], 1) == 0
    assert lower_bound([1, 2, 2, 5], 2) == 1
    assert lower_bound([1, 2, 2, 5], 6) == 4
    print("OK")
