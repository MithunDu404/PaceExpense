export interface Message {
    id: string;
    role: 'user' | 'ai';
    text: string;
    timestamp: Date;
    status?: 'pending' | 'error' | 'sent';
}

export interface ChartDataPoint {
    name: string;
    value: number;
}

export interface ParsedChart {
    type: 'bar' | 'pie';
    data: ChartDataPoint[];
}

export interface CleanedMessage {
    textMessage: string;
    chart: ParsedChart | null;
}