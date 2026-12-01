// src/utils/shuffledCopy.ts
// Fisher-Yates shuffle returning a new array without mutating the input.

export const shuffledCopy = <T>(items: readonly T[], random: () => number = Math.random): T[] => {
    const result = [...items];
    for (let index = result.length - 1; index > 0; index -= 1) {
        const randomIndex = Math.floor(random() * (index + 1));
        [result[index], result[randomIndex]] = [result[randomIndex], result[index]];
    }
    return result;
};
